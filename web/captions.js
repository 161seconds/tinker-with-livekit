const captionPanel = document.querySelector('#caption-panel');
const captionStatus = document.querySelector('#caption-status');
const captionList = document.querySelector('#caption-lines');
const captionEmpty = document.querySelector('#caption-empty');
const captionTab = document.querySelector('#caption-tab');
const summaryTab = document.querySelector('#summary-tab');
const summaryStatus = document.querySelector('#summary-status');
const summaryText = document.querySelector('#summary-text');
const summaryButton = document.querySelector('#refresh-summary');
const downloadButton = document.querySelector('#download-captions');
const openCaptions = document.querySelector('#open-captions');
const languageButtons = document.querySelectorAll('#caption-languages button');
const captionTime = new Intl.DateTimeFormat('vi', { hour: '2-digit', minute: '2-digit' });
let captionLanguage = 'vi';
let summaryLanguage = 'vi';
let captionSession = { lines: new Map(), summaries: new Map(), revision: 0 };

function updateCaptionStatus(label, listening = false) {
  captionStatus.textContent = label;
  captionStatus.dataset.listening = String(listening);
}

function attachCaptions(nextRoom, roomEvents) {
  const current = { lines: new Map(), summaries: new Map(), revision: 0 };
  captionSession = current;
  updateCaptionStatus('Đang kết nối…');
  renderCaptions();
  renderSummary();
  // shortcut: use the SDK's normalized segments until it removes TranscriptionReceived.
  nextRoom.on(roomEvents.TranscriptionReceived, (segments, participant) => {
    if (captionSession !== current) return;
    const speaker = participant === nextRoom.localParticipant ? 'Bạn' : 'Trợ lý';
    for (const segment of segments) {
      const key = `${participant?.identity ?? speaker}:${segment.id}`;
      const text = segment.text.trim();
      const previous = current.lines.get(key);
      if (!text || (previous?.final && !segment.final)) continue;
      if (previous?.text === text && previous.final === segment.final) continue;
      current.lines.set(key, {
        speaker, text, final: segment.final, time: previous?.time ?? new Date(), translations: new Map(),
      });
      if (segment.final) current.revision += 1;
    }
    renderCaptions();
    renderSummary();
    void translateCaptions();
    if (!captionPanel.hidden && summaryTab.getAttribute('aria-selected') === 'true' && !current.summaries.has(summaryLanguage)) {
      void generateSummary();
    }
  });
}

function renderCaptions() {
  const lines = [...captionSession.lines.values()];
  const enabled = captionLanguage !== 'off';
  const scrollTop = captionList.scrollTop;
  const stickToBottom = captionList.scrollHeight - scrollTop - captionList.clientHeight < 40;
  captionList.hidden = !enabled || !lines.length;
  captionEmpty.hidden = enabled && lines.length > 0;
  captionEmpty.textContent = enabled ? 'Phụ đề sẽ hiện khi bạn hoặc trợ lý nói.' : 'Phụ đề đang tắt.';
  downloadButton.disabled = !lines.some((line) => line.final);
  if (!enabled || captionPanel.hidden) return;

  const items = lines.map((line) => {
    const item = document.createElement('li');
    item.innerHTML = '<span class="speaker-mark" aria-hidden="true"></span><div><strong class="speaker"></strong><time></time><p></p><span class="caption-detail"></span></div>';
    item.querySelector('.speaker-mark').textContent = line.speaker === 'Bạn' ? 'B' : 'T';
    item.querySelector('.speaker').textContent = line.speaker;
    const time = item.querySelector('time');
    time.dateTime = line.time.toISOString();
    time.textContent = captionTime.format(line.time);
    const translation = line.translations.get(captionLanguage);
    const body = item.querySelector('p');
    body.textContent = translation ?? line.text;
    body.classList.toggle('interim', !line.final);
    if (line.final && translation == null) {
      item.querySelector('.caption-detail').textContent = translation === null ? 'Bản gốc · Dịch thất bại' : 'Bản gốc · Đang dịch';
    }
    return item;
  });
  captionList.replaceChildren(...items);
  captionList.scrollTop = stickToBottom ? captionList.scrollHeight : scrollTop;
}

async function captionRequest(task, language, text) {
  const response = await fetch('/api/captions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, language, text }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Không xử lý được nội dung.');
  return data.text;
}

async function translateCaptions() {
  const current = captionSession;
  if (current.translating) return;
  current.translating = true;
  try {
    while (captionSession === current && captionLanguage !== 'off' && !captionPanel.hidden) {
      const language = captionLanguage;
      const line = [...current.lines.values()].findLast((entry) => entry.final && !entry.translations.has(language));
      if (!line) break;
      try {
        line.translations.set(language, await captionRequest('translate', language, line.text));
      } catch {
        line.translations.set(language, null);
      }
      if (captionSession === current) renderCaptions();
    }
  } finally {
    current.translating = false;
  }
}

function renderSummary() {
  const result = captionSession.summaries.get(summaryLanguage);
  const outdated = result && result.revision !== captionSession.revision;
  let label = '';
  if (!result) label = 'Tóm tắt sẽ hiện sau khi có lời thoại.';
  else if (result.pending) label = 'Đang tóm tắt…';
  else if (result.error) label = result.error;
  else if (outdated) label = 'Có lời thoại mới.';
  else if (result.truncated) label = 'Tóm tắt phần cuối của cuộc trò chuyện.';
  summaryText.textContent = result?.text ?? '';
  summaryStatus.textContent = label;
  summaryButton.hidden = !result || (!outdated && !result.error);
  summaryButton.disabled = Boolean(result?.pending);
}

async function generateSummary() {
  const current = captionSession;
  const language = summaryLanguage;
  if (current.summaries.get(language)?.pending || !current.revision) return;
  const transcript = [...current.lines.values()].filter((line) => line.final)
    .map((line) => `${line.speaker}: ${line.text}`).join('\n');
  const result = { revision: current.revision, pending: true, truncated: transcript.length > 16_000 };
  current.summaries.set(language, result);
  renderSummary();
  try {
    result.text = await captionRequest('summarize', language, transcript.slice(-16_000));
  } catch {
    result.error = 'Chưa tạo được tóm tắt. Thử lại.';
  } finally {
    result.pending = false;
    if (captionSession === current) renderSummary();
  }
}

function selectCaptionTab(tab) {
  for (const item of [captionTab, summaryTab]) {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
  }
  if (tab === summaryTab) {
    renderSummary();
    if (!captionSession.summaries.has(summaryLanguage)) void generateSummary();
  } else {
    renderCaptions();
  }
}

for (const tab of [captionTab, summaryTab]) {
  tab.addEventListener('click', () => selectCaptionTab(tab));
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? captionTab : event.key === 'End' ? summaryTab : tab === captionTab ? summaryTab : captionTab;
    selectCaptionTab(next);
    next.focus();
  });
}

for (const button of languageButtons) {
  button.addEventListener('click', () => {
    captionLanguage = button.dataset.language;
    if (captionLanguage !== 'off') summaryLanguage = captionLanguage;
    for (const item of languageButtons) item.setAttribute('aria-pressed', String(item === button));
    for (const line of captionSession.lines.values()) {
      if (line.translations.get(captionLanguage) === null) line.translations.delete(captionLanguage);
    }
    renderCaptions();
    void translateCaptions();
  });
}

summaryButton.addEventListener('click', generateSummary);
document.querySelector('#close-captions').addEventListener('click', () => {
  captionPanel.hidden = true;
  openCaptions.hidden = false;
  openCaptions.setAttribute('aria-expanded', 'false');
  openCaptions.focus();
});
openCaptions.addEventListener('click', () => {
  captionPanel.hidden = false;
  openCaptions.hidden = true;
  openCaptions.setAttribute('aria-expanded', 'true');
  captionPanel.querySelector('[aria-selected="true"]').focus();
  renderCaptions();
  void translateCaptions();
  if (summaryTab.getAttribute('aria-selected') === 'true' && !captionSession.summaries.has(summaryLanguage)) {
    void generateSummary();
  }
});
downloadButton.addEventListener('click', () => {
  const transcript = [...captionSession.lines.values()].filter((line) => line.final)
    .map((line) => `[${captionTime.format(line.time)}] ${line.speaker}: ${line.translations.get(summaryLanguage) ?? line.text}`).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([transcript], { type: 'text/plain;charset=utf-8' }));
  link.download = 'livekit-phu-de.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
