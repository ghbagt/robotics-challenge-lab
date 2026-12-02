const widths = { python: 4, bash: 4, json: 2, commands: 2 };
const matching = { '(': ')', '[': ']', '{': '}' };

function unquoted(text, language, context) {
  let quote = context.quote ?? '';
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const mark = text[i];
    if (quote) {
      if (mark === '\\') i++;
      else if (text.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = '';
        result += 'x';
      }
    } else if (mark === '"' || mark === "'") {
      const triple = mark.repeat(3);
      quote = language === 'python' && text.startsWith(triple, i) ? triple : mark;
      i += quote.length - 1;
      result += 'x';
    } else if (mark === '#' && (language === 'python' || language === 'bash' && (!i || /\s/.test(text[i - 1])))) {
      break;
    } else {
      result += mark;
    }
  }
  context.quote = language === 'bash' || quote.length === 3 ? quote : '';
  return result.trimEnd();
}

function reduceIndent(indent, width) {
  if (indent.endsWith('\t')) return indent.slice(0, -1);
  const spaces = / +$/.exec(indent)?.[0].length || 0;
  return indent.slice(0, indent.length - (spaces % width || Math.min(spaces, width)));
}

function openedBrackets(lines, language) {
  const stack = [];
  const context = {};
  for (const line of lines.split('\n')) {
    scanBrackets(unquoted(line, language, context), /^[ \t]*/.exec(line)[0], stack);
  }
  return stack;
}

function scanBrackets(code, indent, stack) {
  for (const token of code) {
    if (matching[token]) stack.push({ token, indent });
    else if (token === matching[stack.at(-1)?.token]) stack.pop();
  }
  return stack;
}

const pythonClauseOpeners = {
  elif: /^(?:if|elif)\b/,
  else: /^(?:(?:async\s+)?for|if|elif|while|except)\b/,
  except: /^(?:try|except)\b/,
  finally: /^(?:try|except|else)\b/,
  case: /^case\s/
};
const bashClosers = { elif: 'fi', else: 'fi', fi: 'fi', done: 'done', esac: 'esac' };
const bashBlocks = { if: 'fi', for: 'done', while: 'done', until: 'done', select: 'done', case: 'esac' };

function bashOpener(previous, closer) {
  const stack = [];
  for (const line of previous) {
    const body = line.trimStart();
    const opening = /^(if|for|while|until|select|case)\s/.exec(body)?.[1];
    const closing = /^(fi|done|esac)\b/.exec(body)?.[1];
    const inlineClosing = /;\s*(fi|done|esac)$/.exec(body)?.[1];
    if (opening && inlineClosing !== bashBlocks[opening]) {
      stack.push({ closer: bashBlocks[opening], indent: line.slice(0, line.length - body.length) });
    } else if (closing && stack.at(-1)?.closer === closing) {
      stack.pop();
    }
  }
  return stack.at(-1)?.closer === closer ? stack.at(-1).indent : undefined;
}

function clauseIndent(language, code, previous, indent, width) {
  const statement = code.trimStart();
  const python = language === 'python';
  const head = statement.match(python
    ? /^(elif|else|except|finally|case)\b.*:$/
    : /^(fi|done|esac|else|elif)(?:$|\s+.+;\s*then$)/)?.[1];
  if (!indent || !head) return indent;
  const parentIndent = reduceIndent(indent, width);
  if (!python) return bashOpener(previous, bashClosers[head]) === parentIndent ? parentIndent : indent;
  const pattern = pythonClauseOpeners[head];
  let closed = false;
  for (let index = previous.length - 1; index >= 0; index--) {
    const line = previous[index];
    if (!line) continue;
    const priorIndent = /^[ \t]*/.exec(line)[0];
    const body = line.trimStart();
    const candidate = pattern.test(body) && line.endsWith(':');
    if (priorIndent === indent && (/^finally\s*:$/.test(body) ||
      head !== 'finally' && /^else\s*:$/.test(body))) closed = true;
    if (priorIndent === indent && candidate && !closed) return indent;
    if (priorIndent.length < indent.length) {
      return priorIndent === parentIndent && candidate ? parentIndent : indent;
    }
  }
  return indent;
}

export function bindCodeIndent(root) {
  for (const box of root.querySelectorAll('textarea[data-code-language]:not([readonly])')) {
    const language = box.dataset.codeLanguage;
    const width = widths[language];
    if (!width) continue;
    const spaces = ' '.repeat(width);
    let leaveWithTab = false;
    box.autocapitalize = 'off';
    box.title = 'Enter 自动缩进。Tab 增加缩进，Shift+Tab 减少缩进。按 Esc 后可用 Tab 离开编辑框。';

    function replace(text, start, end, cursor = start + text.length, selectionEnd = cursor) {
      if (box.maxLength >= 0 && box.value.length + text.length - (end - start) > box.maxLength) return;
      box.setSelectionRange(start, end);
      // Native editing commands preserve undo history in browsers that support them.
      const action = text ? 'insertText' : 'delete';
      if (box.ownerDocument.activeElement !== box || !box.ownerDocument.execCommand?.(action, false, text)) {
        box.setRangeText(text, start, end);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      }
      box.setSelectionRange(cursor, selectionEnd);
    }
    function lineBreak() {
      const {value, selectionStart: start, selectionEnd: end} = box;
      const lineStart = value.slice(0, start).lastIndexOf('\n') + 1;
      const before = value.slice(lineStart, start);
      const indent = /^[ \t]*/.exec(before)[0];
      const context = {};
      const previous = value.slice(0, lineStart).split('\n').map(line => unquoted(line, language, context));
      const code = unquoted(before, language, context);
      const localStack = language === 'python' || language === 'json' ? scanBrackets(code, indent, []) : [];
      const bracket = language === 'bash' ? matching[code.at(-1)] : matching[localStack.at(-1)?.token];
      const continues = bracket ||
        (language === 'python' && code.endsWith(':')) ||
        (language === 'bash' && (/(?:^|[;\s])(?:then|do)$/.test(code) || /^\s*case\s+.+\s+in$/.test(code)));
      const prefix = '\n' + indent + (continues ? spaces : '');
      const right = value.slice(end).match(/^[ \t]*/)[0];
      const next = value[end + right.length];
      const aligned = (language === 'python' || language === 'bash') && start === end && (!next || next === '\n')
        ? clauseIndent(language, code, previous, indent, width) : indent;
      if (aligned !== indent) {
        replace(aligned + before.slice(indent.length) + '\n' + aligned + (continues ? spaces : ''),
          lineStart, end + right.length);
      } else if (bracket && next === bracket) {
        replace(prefix + '\n' + indent, start, end + right.length, start + prefix.length);
      } else {
        replace(prefix, start, end);
      }
    }
    function indentBackspace() {
      const {value, selectionStart: start, selectionEnd: end} = box;
      const lineStart = value.slice(0, start).lastIndexOf('\n') + 1;
      const left = value.slice(lineStart, start);
      if (start !== end || !/^[ \t]+$/.test(left)) return false;
      replace('', lineStart + reduceIndent(left, width).length, start);
      return true;
    }

    box.addEventListener('keydown', event => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') { leaveWithTab = true; return; }
      if (event.key === 'Tab' && leaveWithTab) { leaveWithTab = false; return; }
      leaveWithTab = false;
      const {value, selectionStart: start, selectionEnd: end} = box;
      const lineStart = value.slice(0, start).lastIndexOf('\n') + 1;
      if (event.key === 'Enter') {
        event.preventDefault();
        lineBreak();
      } else if (event.key === 'Backspace' && indentBackspace()) {
        event.preventDefault();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        if (start === end && !event.shiftKey) {
          replace(spaces, start, end);
          return;
        }
        const boundary = start !== end && value[end - 1] === '\n' ? end - 1 : end;
        const newline = value.indexOf('\n', boundary);
        const tail = newline === -1 ? value.length : newline;
        const lines = value.slice(lineStart, tail).split('\n');
        const transformed = lines.map(line => event.shiftKey ? line.replace(new RegExp('^(?:\\t| {1,' + width + '})'), '') : spaces + line);
        const result = transformed.join('\n');
        if (start === end) {
          replace(result, lineStart, tail, Math.max(lineStart, start + transformed[0].length - lines[0].length));
        } else {
          replace(result, lineStart, tail, lineStart, lineStart + result.length);
        }
      }
    });
    box.addEventListener('beforeinput', event => {
      if (event.isComposing || !event.cancelable) return;
      if (['insertLineBreak', 'insertParagraph'].includes(event.inputType)) {
        event.preventDefault();
        lineBreak();
      } else if (event.inputType === 'deleteContentBackward' && indentBackspace()) {
        event.preventDefault();
      } else if (event.inputType === 'insertText' && [']', '}', ')'].includes(event.data) &&
          (language === 'json' || language === 'python')) {
        const {value, selectionStart: start, selectionEnd: end} = box;
        const lineStart = value.slice(0, start).lastIndexOf('\n') + 1;
        const left = value.slice(lineStart, start);
        if (start !== end || !/^[ \t]+$/.test(left)) return;
        const opener = openedBrackets(value.slice(0, lineStart), language).at(-1);
        if (opener && matching[opener.token] === event.data && left.length > opener.indent.length) {
          event.preventDefault();
          replace(opener.indent + event.data, lineStart, end);
        }
      }
    });
    box.addEventListener('blur', () => { leaveWithTab = false; });
  }
}
