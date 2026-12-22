const sessionButton = document.querySelector('#session');
const micButton = document.querySelector('#mic');
const playButton = document.querySelector('#play');
const voiceLanguage = document.querySelector('#voice-language');
const voiceLanguageStatus = document.querySelector('#voice-language-status');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const audio = document.querySelector('#audio');
const youLabel = document.querySelector('#you-label');
let room;
let agentIdentity;
let activeVoiceLanguage = voiceLanguage.value;
let changingVoice = false;

function showError(message = '') {
  error.textContent = message;
  error.hidden = !message;
}

function showMic(enabled) {
  micButton.textContent = enabled ? 'Tắt mic' : 'Bật mic';
  youLabel.textContent = enabled ? 'Bạn' : 'Bạn (mic đang tắt)';
  document.body.toggleAttribute('data-muted', !enabled);
}

function reset() {
  room = undefined;
  agentIdentity = undefined;
  changingVoice = false;
  voiceLanguage.value = activeVoiceLanguage;
  voiceLanguage.disabled = false;
  voiceLanguageStatus.hidden = true;
  audio.replaceChildren();
  stopWave();
  showMic(true);
  document.body.dataset.state = 'idle';
  status.textContent = 'Chưa kết nối';
  sessionButton.textContent = 'Bắt đầu nói chuyện';
  sessionButton.disabled = false;
  micButton.hidden = true;
  playButton.hidden = true;
}

sessionButton.addEventListener('click', async () => {
  showError();
  sessionButton.disabled = true;
  if (room) {
    await room.disconnect();
    reset();
    return;
  }

  document.body.dataset.state = 'connecting';
  status.textContent = 'Đang kết nối…';
  voiceLanguage.disabled = true;
  let nextRoom;
  let micTrack;
  let agentTimeout;
  try {
    const response = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceLanguage: activeVoiceLanguage }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không tạo được phiên thoại.');

    const { Room, RoomEvent, Track, createLocalAudioTrack } = window.LivekitClient;
    status.textContent = 'Đang xin quyền mic…';
    micTrack = await createLocalAudioTrack();
    status.textContent = 'Đang kết nối…';
    nextRoom = new Room();
    room = nextRoom;
    attachCaptions(nextRoom, RoomEvent);
    let agentReady = false;
    nextRoom
      .on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
        if (track.kind !== Track.Kind.Audio || room !== nextRoom) return;
        audio.append(track.attach());
        if (participant.isAgent) {
          agentIdentity = participant.identity;
          connectWave('agent', track);
          voiceLanguage.disabled = changingVoice;
        }
        agentReady = true;
        clearTimeout(agentTimeout);
        showError();
        status.textContent = 'Đang trong cuộc gọi';
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()))
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (room === nextRoom) playButton.hidden = nextRoom.canPlaybackAudio;
      })
      .on(RoomEvent.Reconnecting, () => {
        voiceLanguage.disabled = true;
        status.textContent = 'Đang kết nối lại…';
      })
      .on(RoomEvent.Reconnected, () => {
        voiceLanguage.disabled = !agentIdentity || changingVoice;
        status.textContent = agentReady ? 'Đang trong cuộc gọi' : 'Đang chờ trợ lý…';
      })
      .on(RoomEvent.ParticipantDisconnected, (participant) => {
        if (participant.identity === agentIdentity) {
          agentIdentity = undefined;
          voiceLanguage.disabled = true;
        }
      })
      .on(RoomEvent.Disconnected, () => {
        clearTimeout(agentTimeout);
        micTrack.stop();
        if (room === nextRoom) reset();
      });

    startWave();
    connectWave('you', micTrack);
    await nextRoom.connect(data.serverUrl, data.participantToken);
    await nextRoom.localParticipant.publishTrack(micTrack, { source: Track.Source.Microphone });
    if (!agentReady) {
      status.textContent = 'Đang chờ trợ lý…';
      agentTimeout = setTimeout(() => {
        showError('Chưa nghe thấy trợ lý. Kiểm tra agent đang chạy và xem log của agent.');
      }, 20000);
    }
    document.body.dataset.state = 'connected';
    sessionButton.textContent = 'Kết thúc';
    sessionButton.disabled = false;
    showMic(true);
    micButton.hidden = false;
  } catch (cause) {
    micTrack?.stop();
    await nextRoom?.disconnect();
    reset();
    const micDenied = cause.name === 'NotAllowedError' || cause.name === 'PermissionDeniedError';
    showError(micDenied ? 'Cho phép trình duyệt truy cập mic, rồi thử lại.' : cause.message);
  }
});

voiceLanguage.addEventListener('change', async () => {
  const language = voiceLanguage.value;
  const currentRoom = room;
  if (!currentRoom) {
    activeVoiceLanguage = language;
    return;
  }

  changingVoice = true;
  voiceLanguage.disabled = true;
  voiceLanguageStatus.textContent = 'Đang đổi ngôn ngữ nói…';
  voiceLanguageStatus.hidden = false;
  try {
    await currentRoom.localParticipant.performRpc({
      destinationIdentity: agentIdentity,
      method: 'setVoiceLanguage',
      payload: language,
    });
    if (room !== currentRoom) return;
    activeVoiceLanguage = language;
    voiceLanguageStatus.textContent = 'Áp dụng từ lượt trả lời tiếp theo.';
  } catch {
    if (room !== currentRoom) return;
    voiceLanguage.value = activeVoiceLanguage;
    voiceLanguageStatus.textContent = 'Không đổi được ngôn ngữ nói. Thử lại.';
  } finally {
    if (room === currentRoom) {
      changingVoice = false;
      voiceLanguage.disabled = !agentIdentity || currentRoom.state !== 'connected';
    }
  }
});

micButton.addEventListener('click', async () => {
  const currentRoom = room;
  if (!currentRoom) return;
  micButton.disabled = true;
  try {
    const enabled = !currentRoom.localParticipant.isMicrophoneEnabled;
    await currentRoom.localParticipant.setMicrophoneEnabled(enabled);
    if (room === currentRoom) showMic(enabled);
  } catch {
    if (room === currentRoom) showError('Không đổi được trạng thái mic.');
  } finally {
    micButton.disabled = false;
  }
});

playButton.addEventListener('click', async () => {
  try {
    await room?.startAudio();
  } catch {
    showError('Không phát được âm thanh. Kiểm tra cài đặt âm thanh của trình duyệt.');
  }
});
