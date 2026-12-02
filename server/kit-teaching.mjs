import { createHash } from 'node:crypto';
import teaching from '../content/kit-teaching.json' with { type: 'json' };

const edition = kit => teaching[kit.lessonId]?.[`${kit.id}@${kit.version}`];

export function kitCommandNotes(kit, commands) {
  if (kit.mode === 'hardware') return [];
  const definitions = edition(kit)?.commands;
  return (commands || []).flatMap(command => definitions && Object.hasOwn(definitions, command)
    ? [{ command, ...definitions[command] }] : []);
}

export function kitSourceNotes(kit, file, content) {
  if (kit.mode === 'hardware') return undefined;
  const files = edition(kit)?.files;
  const guide = files && Object.hasOwn(files, file.path) ? files[file.path] : undefined;
  if (!guide) return undefined;
  const normalized = (content ?? file.bytes.toString('utf8')).replace(/\r\n?/g, '\n');
  const digest = createHash('sha256').update(normalized).digest('hex');
  return digest === guide.sourceSha256 ? guide : undefined;
}
