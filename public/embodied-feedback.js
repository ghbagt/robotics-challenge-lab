const time = value => Number.isSafeInteger(value) && value >= 0;
const text = value => typeof value === 'string' && value.length > 0;
const protocols = {
  ROSpider: {
    initial:'等待服务响应', response:'enter_response', completion:'finish_message',
    responseOk: event => event.success === true,
    completionOk: event => event.data === true,
    ready:'服务受理，等待阶段完成'
  },
  SpiderPi: {
    initial:'等待识别进程', response:'process_exit', completion:'motion_observed',
    responseOk: event => event.exit_code === 0 && typeof event.direction === 'string' &&
      ['left','center','right'].includes(event.direction),
    completionOk: event => event.completed === true,
    ready:'方向通过校验，请求动作'
  }
};

export function replayEmbodied({model, request_id, start_ms, limit_ms, events}) {
  if (!text(model) || !Object.hasOwn(protocols, model) || !text(request_id) || !time(start_ms) ||
      !time(limit_ms) || limit_ms === 0 || !Array.isArray(events) || events.length < 1 || events.length > 80) {
    throw new Error('填写机型、请求编号、起点、正整数毫秒时限与 1–80 条事件。');
  }
  const protocol = protocols[model];
  const kinds = [protocol.response, protocol.completion, 'tick'];
  let previousTime = start_ms;
  let phase = 'response';
  let outcome = 'running';
  const trace = [{t_ms:start_ms, event:'start', action:protocol.initial}];
  for (const [index,event] of events.entries()) {
    if (!event || !time(event.t_ms) || event.t_ms < previousTime || !kinds.includes(event.kind) ||
        (event.kind !== 'tick' && !text(event.request_id))) {
      throw new Error('第 '+(index+1)+' 条事件的顺序、类型或编号无效。请按当前机型填写。');
    }
    previousTime = event.t_ms;
    let action = '任务已结束，忽略';
    if (phase !== 'closed') {
      if (event.t_ms - start_ms >= limit_ms) {
        phase = 'closed';
        outcome = 'timeout';
        action = '到达时限，请求停止';
      } else if (event.kind === 'tick') {
        action = '继续等待';
      } else if (event.request_id !== request_id) {
        action = '其他请求的事件，忽略';
      } else if (phase === 'response' && event.kind === protocol.response) {
        if (protocol.responseOk(event)) {
          phase = 'completion';
          action = protocol.ready;
        } else {
          phase = 'closed';
          outcome = 'rejected';
          action = '响应或方向无效，请求停止';
        }
      } else if (phase === 'completion' && event.kind === protocol.completion && protocol.completionOk(event)) {
        phase = 'closed';
        outcome = 'completed';
        action = '收到独立完成证据';
      } else {
        action = '当前阶段缺少有效进展';
      }
    }
    trace.push({t_ms:event.t_ms, event:event.kind, action});
  }
  return {model, request_id, outcome, trace};
}

export const embodiedExamples = [
  {
    label:'ROSpider 服务与完成消息',
    input:{model:'ROSpider',request_id:'s-path-02',start_ms:0,limit_ms:300,events:[
      {t_ms:50,kind:'enter_response',request_id:'s-path-02',success:true},
      {t_ms:100,kind:'finish_message',request_id:'s-path-01',data:true},
      {t_ms:200,kind:'finish_message',request_id:'s-path-02',data:true}
    ]}
  },
  {
    label:'SpiderPi 识别进程与动作观察',
    input:{model:'SpiderPi',request_id:'shape-02',start_ms:0,limit_ms:300,events:[
      {t_ms:80,kind:'process_exit',request_id:'shape-02',exit_code:0,direction:'left'},
      {t_ms:130,kind:'tick'},
      {t_ms:230,kind:'motion_observed',request_id:'shape-02',completed:true}
    ]}
  }
];
