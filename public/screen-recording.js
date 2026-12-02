const videoFormats = [
  ['video/webm;codecs=vp8', 'webm'],
  ['video/webm', 'webm'],
  ['video/mp4', 'mp4']
];

export function screenRecordingMarkup(lessonId) {
  if (!['rookie-vision-record', 'rookie-reproduce'].includes(lessonId)) return '';
  return '<section data-screen-recording hidden><h3>在浏览器录屏</h3>' +
    '<p>请保留此提交页，在另一个窗口进行实际操作，并选择录制该窗口。录屏只录画面，可把解释写在窗口内。结束后先回看，确认命令、输入和输出可辨，再提交视频。</p>' +
    '<button type="button" class="btn" data-record-start>开始录屏</button> ' +
    '<button type="button" class="btn" data-record-stop hidden>结束录屏</button>' +
    '<p role="status" data-record-status></p>' +
    '<video data-record-preview controls playsinline disablepictureinpicture hidden></video></section>';
}

export function bindScreenRecording(form, input, maxMB) {
  const box = form.querySelector('[data-screen-recording]');
  if (!box || !navigator.mediaDevices?.getDisplayMedia || !globalThis.MediaRecorder ||
    !globalThis.DataTransfer) return;
  const format = videoFormats.find(([type]) => MediaRecorder.isTypeSupported(type));
  if (!format) return;
  const [mimeType, extension] = format;
  const start = box.querySelector('[data-record-start]');
  const stop = box.querySelector('[data-record-stop]');
  const status = box.querySelector('[data-record-status]');
  const preview = box.querySelector('[data-record-preview]');
  const limit = maxMB * 1024 * 1024;
  let stream;
  let recorder;
  let previewUrl;
  let selectedRecording;
  let disposed = false;
  box.hidden = false;

  function stopTracks() {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
  }
  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    preview.removeAttribute('src');
    preview.hidden = true;
  }
  function finish() {
    stop.disabled = true;
    if (recorder?.state === 'recording') recorder.stop();
    stopTracks();
  }
  function ready(message) {
    stopTracks();
    recorder = undefined;
    start.disabled = false;
    stop.hidden = true;
    status.textContent = message;
  }
  function dispose() {
    observer.disconnect();
    removeEventListener('pagehide', onPageHide);
    disposed = true;
    finish();
    clearPreview();
  }
  function onPageHide(event) {
    if (event.persisted) finish();
    else dispose();
  }
  const observer = new MutationObserver(() => {
    if (!form.isConnected || !box.isConnected) dispose();
  });
  observer.observe(document.body, {childList: true, subtree: true});
  addEventListener('pagehide', onPageHide);

  input.addEventListener('change', () => {
    if (input.files[0] === selectedRecording) return;
    selectedRecording = undefined;
    clearPreview();
    if (!recorder) status.textContent = '';
  });
  start.addEventListener('click', async () => {
    if (input.disabled) return;
    start.disabled = true;
    status.textContent = '请选择要录制的窗口。';
    const chunks = [];
    let size = 0;
    let failure = '';
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({video: {frameRate: {ideal: 15, max: 20}}, audio: false});
      if (disposed || !form.isConnected) { stopTracks(); return; }
      if (input.disabled) return ready('视频正在提交。');
      const tracks = stream.getVideoTracks();
      if (!tracks.length) throw new Error('No video track');
      recorder = new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 1_800_000});
      recorder.addEventListener('dataavailable', event => {
        if (failure || !event.data.size) return;
        size += event.data.size;
        if (size <= limit) chunks.push(event.data);
        else {
          failure = '录屏超过 ' + maxMB + ' MB，请重新录制较短的一段。';
          finish();
        }
      });
      recorder.addEventListener('error', () => {
        failure = '录制中断，请重新录制或选择已有视频。';
        finish();
      });
      recorder.addEventListener('stop', () => {
        if (disposed || !form.isConnected || !box.isConnected) return;
        if (input.disabled) return ready('视频正在提交。');
        if (failure || !chunks.length) return ready(failure || '没有录到画面，请重试。');
        const type = 'video/' + extension;
        selectedRecording = new File(chunks, 'lesson-recording.' + extension, {type});
        const files = new DataTransfer();
        files.items.add(selectedRecording);
        input.files = files.files;
        selectedRecording = input.files[0];
        input.dispatchEvent(new Event('change', {bubbles: true}));
        clearPreview();
        previewUrl = URL.createObjectURL(selectedRecording);
        preview.src = previewUrl;
        preview.hidden = false;
        ready('视频已选中。请回看下方录屏，再用本关提交按钮上传。');
      }, {once: true});
      for (const track of tracks) track.addEventListener('ended', finish, {once: true});
      recorder.start(500);
      stop.hidden = false;
      stop.disabled = false;
      status.textContent = '录屏中。完成实际操作后结束录屏。';
    } catch (error) {
      if (disposed) return;
      ready(error.name === 'NotAllowedError' ? '未选择共享窗口。可以重试，或上传已有视频。'
        : '录屏暂不可用，可以上传已有视频。');
    }
  });
  stop.addEventListener('click', finish);
}
