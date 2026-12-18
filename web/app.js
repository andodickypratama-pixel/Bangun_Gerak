const liveClockEl = document.getElementById('live-clock');
const alarmStatusText = document.getElementById('alarm-status-text');
const alarmTimeInput = document.getElementById('alarm-time');
const targetPushupInput = document.getElementById('target-pushup');
const targetSquatInput = document.getElementById('target-squat');

const btnSetAlarm = document.getElementById('btn-set-alarm');
const btnCancelAlarm = document.getElementById('btn-cancel-alarm');
const btnTestAlarm = document.getElementById('btn-test-alarm');

const alarmBanner = document.getElementById('alarm-banner');
const pushupCountEl = document.getElementById('pushup-count');
const pushupTargetEl = document.getElementById('pushup-target');
const squatCountEl = document.getElementById('squat-count');
const squatTargetEl = document.getElementById('squat-target');
const cardPushup = document.getElementById('card-pushup');
const cardSquat = document.getElementById('card-squat');

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const statusBadge = document.getElementById('status-badge');
const poseStateEl = document.getElementById('pose-state');
const btnSwitch = document.getElementById('btn-switch');
const btnMute = document.getElementById('btn-mute');

const recordsList = document.getElementById('records-list');
const emptyRecords = document.getElementById('empty-records');
const btnClearRecords = document.getElementById('btn-clear-records');

// State
let scheduledTime = null; // "HH:MM"
let targetPushups = 5;
let targetSquats = 5;
let pushupCount = 0;
let squatCount = 0;
let pushupStage = 'up';
let squatStage = 'up';

let alarmRinging = false;
let alarmInterval = null;
let audioCtx = null;

let pose = null;
let stream = null;
let facingMode = 'user';
let isCameraRunning = false;
let animationId = null;

// Tab navigation
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-content').forEach((c) => {
    c.classList.toggle('active', c.id === `tab-${tabName}`);
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Live Clock & Alarm Checker
setInterval(() => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  liveClockEl.textContent = `${hh}:${mm}:${ss}`;

  if (scheduledTime && !alarmRinging && `${hh}:${mm}` === scheduledTime && ss === '00') {
    triggerAlarm();
  }
}, 1000);

// Web Audio API Alarm Sound
function playBeep() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(880, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.25);
}

function startAlarmSound() {
  if (alarmInterval) clearInterval(alarmInterval);
  playBeep();
  alarmInterval = setInterval(playBeep, 700);
}

function stopAlarmSound() {
  if (alarmInterval) {
    clearInterval(alarmInterval);
    alarmInterval = null;
  }
}

// Set & Cancel Alarm
btnSetAlarm.addEventListener('click', () => {
  if (!alarmTimeInput.value) {
    alert('Pilih jam alarm terlebih dahulu.');
    return;
  }
  scheduledTime = alarmTimeInput.value;
  targetPushups = Math.max(0, parseInt(targetPushupInput.value, 10) || 0);
  targetSquats = Math.max(0, parseInt(targetSquatInput.value, 10) || 0);

  if (targetPushups === 0 && targetSquats === 0) {
    alert('Minimal salah satu target (Push-Up atau Squat) harus lebih dari 0.');
    return;
  }

  alarmStatusText.textContent = `Alarm aktif pukul ${scheduledTime} (${targetPushups} Push-Up, ${targetSquats} Squat)`;
  btnCancelAlarm.disabled = false;
});

btnCancelAlarm.addEventListener('click', () => {
  scheduledTime = null;
  alarmStatusText.textContent = 'Belum ada alarm aktif';
  btnCancelAlarm.disabled = true;
});

btnTestAlarm.addEventListener('click', () => {
  targetPushups = Math.max(0, parseInt(targetPushupInput.value, 10) || 0);
  targetSquats = Math.max(0, parseInt(targetSquatInput.value, 10) || 0);
  if (targetPushups === 0 && targetSquats === 0) {
    targetPushups = 5;
    targetSquats = 5;
  }
  triggerAlarm();
});

async function triggerAlarm() {
  alarmRinging = true;
  pushupCount = 0;
  squatCount = 0;
  pushupStage = 'up';
  squatStage = 'up';

  pushupCountEl.textContent = '0';
  squatCountEl.textContent = '0';
  pushupTargetEl.textContent = targetPushups;
  squatTargetEl.textContent = targetSquats;
  cardPushup.classList.toggle('done', targetPushups === 0);
  cardSquat.classList.toggle('done', targetSquats === 0);

  alarmBanner.classList.remove('hidden');
  btnMute.disabled = false;
  switchTab('workout');
  startAlarmSound();
  await startCamera();
}

function completeMission() {
  alarmRinging = false;
  scheduledTime = null;
  stopAlarmSound();
  stopCamera();
  alarmBanner.classList.add('hidden');
  btnMute.disabled = true;
  btnCancelAlarm.disabled = true;
  alarmStatusText.textContent = 'Misi selesai! Alarm dimatikan.';

  // Simpan ke riwayat
  const records = JSON.parse(localStorage.getItem('bangun_gerak_records') || '[]');
  records.unshift({
    date: new Date().toLocaleString('id-ID'),
    pushups: pushupCount,
    squats: squatCount,
  });
  localStorage.setItem('bangun_gerak_records', JSON.stringify(records));
  loadRecords();

  alert('Selamat! Target Push-Up dan Squat tercapai. Alarm dimatikan!');
}

btnMute.addEventListener('click', () => {
  stopAlarmSound();
  btnMute.disabled = true;
});

// Hitung sudut 3 titik
function calculateAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180.0) / Math.PI);
  if (angle > 180.0) angle = 360 - angle;
  return angle;
}

function onPoseResults(results) {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!results.poseLandmarks) {
    poseStateEl.textContent = 'Tubuh tidak terdeteksi';
    return;
  }

  // Gambar kerangka MediaPipe Pose
  if (window.drawConnectors && window.POSE_CONNECTIONS) {
    drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#22c55e', lineWidth: 3 });
    drawLandmarks(ctx, results.poseLandmarks, { color: '#38bdf8', lineWidth: 1, radius: 4 });
  }

  const lm = results.poseLandmarks;

  // 1. Deteksi Push-Up (sudut siku: bahu 11/12, siku 13/14, pergelangan 15/16)
  if (pushupCount < targetPushups) {
    const elbowAngle = calculateAngle(lm[11], lm[13], lm[15]);
    if (elbowAngle < 95) {
      pushupStage = 'down';
      poseStateEl.textContent = 'Push-Up: TURUN';
    } else if (elbowAngle > 155 && pushupStage === 'down') {
      pushupStage = 'up';
      pushupCount += 1;
      pushupCountEl.textContent = pushupCount;
      poseStateEl.textContent = 'Push-Up: +1';
      if (pushupCount >= targetPushups) cardPushup.classList.add('done');
    }
  }

  // 2. Deteksi Squat (sudut lutut: pinggul 23/24, lutut 25/26, pergelangan kaki 27/28)
  if (squatCount < targetSquats) {
    const kneeAngle = calculateAngle(lm[23], lm[25], lm[27]);
    if (kneeAngle < 100) {
      squatStage = 'down';
      poseStateEl.textContent = 'Squat: TURUN';
    } else if (kneeAngle > 160 && squatStage === 'down') {
      squatStage = 'up';
      squatCount += 1;
      squatCountEl.textContent = squatCount;
      poseStateEl.textContent = 'Squat: +1';
      if (squatCount >= targetSquats) cardSquat.classList.add('done');
    }
  }

  // Cek apakah semua target tercapai
  if (alarmRinging && pushupCount >= targetPushups && squatCount >= targetSquats) {
    completeMission();
  }
}

async function detectLoop() {
  if (!isCameraRunning || !pose) return;
  if (video.readyState >= 2) {
    await pose.send({ image: video });
  }
  animationId = requestAnimationFrame(detectLoop);
}

async function startCamera() {
  try {
    statusBadge.textContent = 'Memuat MediaPipe Pose...';
    if (!pose) {
      pose = new Pose({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
      });
      pose.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      pose.onResults(onPoseResults);
    }

    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode },
      audio: false,
    });

    video.srcObject = stream;
    await video.play();

    isCameraRunning = true;
    statusBadge.textContent = 'Kamera Aktif (MediaPipe Pose)';
    btnSwitch.disabled = false;
    detectLoop();
  } catch (err) {
    console.error(err);
    statusBadge.textContent = 'Gagal akses kamera';
    alert('Tidak dapat mengakses kamera. Pastikan izin kamera aktif dan dibuka via localhost/HTTPS.');
  }
}

function stopCamera() {
  isCameraRunning = false;
  if (animationId) cancelAnimationFrame(animationId);
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  statusBadge.textContent = 'Menunggu alarm...';
  btnSwitch.disabled = true;
}

btnSwitch.addEventListener('click', () => {
  facingMode = facingMode === 'user' ? 'environment' : 'user';
  if (isCameraRunning) startCamera();
});

// Riwayat
function loadRecords() {
  const records = JSON.parse(localStorage.getItem('bangun_gerak_records') || '[]');
  recordsList.innerHTML = '';
  emptyRecords.style.display = records.length ? 'none' : 'block';

  records.forEach((rec) => {
    const li = document.createElement('li');
    li.className = 'record-item';
    li.innerHTML = `
      <span class="record-date">${rec.date}</span>
      <span class="record-reps">${rec.pushups} Push-Up · ${rec.squats} Squat</span>
    `;
    recordsList.appendChild(li);
  });
}

btnClearRecords.addEventListener('click', () => {
  localStorage.removeItem('bangun_gerak_records');
  loadRecords();
});

loadRecords();
