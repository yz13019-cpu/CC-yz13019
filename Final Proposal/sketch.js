// ChatGPT helped draft this prototype. Week 8 inspired the color sampling and Week 10 inspired the sound mapping.
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pitches = [
  { name: "Do", frequency: 261.63 },
  { name: "Re", frequency: 293.66 },
  { name: "Mi", frequency: 329.63 },
  { name: "Fa", frequency: 349.23 },
  { name: "Sol", frequency: 392.00 },
  { name: "La", frequency: 440.00 },
  { name: "Ti", frequency: 493.88 }
];

const storageKey = "focus-mosaic-calendar-v1";
const monthFormat = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "full" });
const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

const calendar = document.querySelector("#calendar");
const activityList = document.querySelector("#activities");
const activityInput = document.querySelector("#activity");
const colorInput = document.querySelector("#activity-color");
const playButton = document.querySelector("#play-month");
const status = document.querySelector("#status");
const video = document.querySelector("#video");
const canvas = document.querySelector("#color-image");
const context = canvas.getContext("2d", { willReadFrequently: true });
const cameraButton = document.querySelector("#camera");
const snapshotButton = document.querySelector("#snapshot");

let selectedDate = new Date();
let shownMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
let activities = loadActivities();
let audio;
let cameraStream;
let isPlaying = false;

function dateKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [date.getFullYear(), month, day].join("-");
}

function loadActivities() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(items) ? items : [];
  } catch {
    status.textContent = "Saved activities are unavailable in this browser.";
    return [];
  }
}

function saveActivities() {
  // I keep only the date, color, activity, and completion time. The picture stays in the canvas.
  try {
    localStorage.setItem(storageKey, JSON.stringify(activities));
    return true;
  } catch {
    status.textContent = "Browser storage is unavailable. Activities will last until you close this page.";
    return false;
  }
}

function currentMonthActivities() {
  const month = dateKey(shownMonth).slice(0, 7);
  return activities.filter(activity => activity.date.startsWith(month));
}

function makeSwatch(activity) {
  const swatch = document.createElement("span");
  swatch.className = activity.completedAt ? "swatch" : "swatch pending";
  swatch.style.backgroundColor = activity.color;
  swatch.setAttribute("aria-hidden", "true");
  return swatch;
}

function renderCalendar() {
  document.querySelector("#calendar-title").textContent = monthFormat.format(shownMonth);
  document.querySelector("#selected-date").textContent = dateFormat.format(selectedDate);
  calendar.replaceChildren();

  for (const weekday of weekdays) {
    const heading = document.createElement("span");
    heading.className = "weekday";
    heading.textContent = weekday;
    calendar.append(heading);
  }

  const year = shownMonth.getFullYear();
  const month = shownMonth.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let index = 0; index < shownMonth.getDay(); index++) {
    const empty = document.createElement("span");
    empty.setAttribute("aria-hidden", "true");
    calendar.append(empty);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const key = dateKey(date);
    const pitch = pitches[date.getDay()];
    const entries = activities.filter(activity => activity.date === key);
    const button = document.createElement("button");
    const number = document.createElement("strong");
    const note = document.createElement("small");
    const swatches = document.createElement("span");
    button.type = "button";
    button.className = "day";
    button.dataset.date = key;
    button.setAttribute("aria-pressed", String(key === dateKey(selectedDate)));
    button.setAttribute("aria-label", `${dateFormat.format(date)}, ${pitch.name}, ${entries.length} activities`);
    number.textContent = day;
    note.textContent = pitch.name;
    swatches.className = "day-swatches";
    for (const entry of entries) {
      swatches.append(makeSwatch(entry));
    }
    button.append(number, note, swatches);
    calendar.append(button);
  }

  const monthActivities = currentMonthActivities();
  const complete = monthActivities.length > 0 && monthActivities.every(activity => activity.completedAt);
  playButton.disabled = isPlaying || !complete;
  document.querySelector("#playback-help").textContent = complete
    ? "Play the completed dates from earliest to latest."
    : "Complete the activities in this month to unlock its melody.";
}

function renderActivities() {
  const entries = activities.filter(activity => activity.date === dateKey(selectedDate));
  activityList.replaceChildren();
  for (const activity of entries) {
    const row = document.createElement("li");
    const description = document.createElement("span");
    row.className = "activity-item";
    description.textContent = activity.completedAt
      ? `${activity.label} · Done ${timeFormat.format(new Date(activity.completedAt))}`
      : activity.label;
    row.append(makeSwatch(activity), description);
    if (!activity.completedAt) {
      const finish = document.createElement("button");
      finish.type = "button";
      finish.textContent = "Mark done";
      finish.addEventListener("click", () => completeActivity(activity));
      row.append(finish);
    }
    activityList.append(row);
  }
  if (entries.length === 0) {
    const empty = document.createElement("li");
    empty.className = "hint";
    empty.textContent = "No activities saved for this date.";
    activityList.append(empty);
  }
}

function render() {
  renderCalendar();
  renderActivities();
}

function changeMonth(offset) {
  shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + offset, 1);
  selectedDate = shownMonth;
  render();
}

async function prepareAudio() {
  audio ??= new AudioContext();
  if (audio.state === "suspended") {
    await audio.resume();
  }
}

function playNote(pitch, start) {
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = pitch.frequency;
  volume.gain.setValueAtTime(0.001, start);
  volume.gain.exponentialRampToValueAtTime(0.14, start + 0.025);
  volume.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
  oscillator.connect(volume);
  volume.connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.29);
  oscillator.onended = () => {
    oscillator.disconnect();
    volume.disconnect();
  };
}

async function completeActivity(activity) {
  if (activity.completedAt) return;
  activity.completedAt = new Date().toISOString();
  const saved = saveActivities();
  const pitch = pitches[new Date(activity.date + "T12:00:00").getDay()];
  render();
  if (saved) status.textContent = `Completed ${activity.label}. ${pitch.name} is this date's note.`;
  try {
    await prepareAudio();
    playNote(pitch, audio.currentTime + 0.025);
  } catch {
    status.textContent = "The activity is marked done. Sound is unavailable in this browser.";
  }
}

async function playMonth() {
  const items = currentMonthActivities();
  if (isPlaying || items.length === 0 || items.some(activity => !activity.completedAt)) return;

  // Several activities can share a date. During playback, each date gets one note.
  const dates = [...new Set(items.map(activity => activity.date))].sort();
  isPlaying = true;
  playButton.disabled = true;
  try {
    await prepareAudio();
    const step = 0.4;
    const start = audio.currentTime + 0.08;
    dates.forEach((date, index) => {
      const pitch = pitches[new Date(date + "T12:00:00").getDay()];
      playNote(pitch, start + index * step);
    });

    // I use the audio clock to highlight the cell that is currently sounding.
    function followPlayback() {
      const index = Math.floor((audio.currentTime - start) / step);
      if (index >= dates.length) {
        isPlaying = false;
        renderCalendar();
        status.textContent = "The melody has finished.";
        return;
      }
      for (const cell of calendar.querySelectorAll(".day")) {
        cell.classList.toggle("playing", cell.dataset.date === dates[index]);
      }
      requestAnimationFrame(followPlayback);
    }
    status.textContent = "Playing completed dates.";
    requestAnimationFrame(followPlayback);
  } catch {
    isPlaying = false;
    renderCalendar();
    status.textContent = "Playback is unavailable in this browser.";
  }
}

function showImage(image, width, height) {
  const scale = Math.min(1, 900 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  canvas.hidden = false;
  status.textContent = "Click a spot on the image to pick its color.";
}

function stopCamera() {
  cameraStream?.getTracks().forEach(track => track.stop());
  cameraStream = undefined;
  video.srcObject = null;
  video.hidden = true;
  snapshotButton.hidden = true;
  cameraButton.textContent = "Open camera";
}

calendar.addEventListener("click", event => {
  const cell = event.target.closest(".day");
  if (!cell) return;
  selectedDate = new Date(cell.dataset.date + "T12:00:00");
  render();
  calendar.querySelector('[aria-pressed="true"]').focus();
});
document.querySelector("#previous-month").addEventListener("click", () => changeMonth(-1));
document.querySelector("#next-month").addEventListener("click", () => changeMonth(1));
document.querySelector("#today").addEventListener("click", () => {
  selectedDate = new Date();
  shownMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  render();
});
playButton.addEventListener("click", playMonth);

document.querySelector("#activity-form").addEventListener("submit", event => {
  event.preventDefault();
  const label = activityInput.value.trim();
  if (!label) {
    status.textContent = "Enter an activity name.";
    return;
  }
  activities.push({ date: dateKey(selectedDate), label, color: colorInput.value, completedAt: null });
  activityInput.value = "";
  if (saveActivities()) status.textContent = `Added ${label} to ${dateFormat.format(selectedDate)}.`;
  render();
});

document.querySelector("#photo").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  stopCamera();
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    showImage(image, image.naturalWidth, image.naturalHeight);
  } catch {
    status.textContent = "This photo could not be opened. Try a PNG or JPEG.";
  } finally {
    URL.revokeObjectURL(url);
  }
});

cameraButton.addEventListener("click", async () => {
  if (cameraStream) {
    stopCamera();
    return;
  }
  cameraButton.disabled = true;
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    video.srcObject = cameraStream;
    video.hidden = false;
    snapshotButton.hidden = false;
    cameraButton.textContent = "Close camera";
  } catch {
    stopCamera();
    status.textContent = "The camera is unavailable. You can choose a photo instead.";
  } finally {
    cameraButton.disabled = false;
  }
});
snapshotButton.addEventListener("click", () => {
  if (!video.videoWidth || !video.videoHeight) return;
  showImage(video, video.videoWidth, video.videoHeight);
  stopCamera();
});
canvas.addEventListener("click", event => {
  const bounds = canvas.getBoundingClientRect();
  // The preview can shrink on phones. I convert the click back to a pixel in the original canvas.
  const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - bounds.left) * canvas.width / bounds.width)));
  const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - bounds.top) * canvas.height / bounds.height)));
  const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
  colorInput.value = "#" + [red, green, blue].map(value => value.toString(16).padStart(2, "0")).join("");
  status.textContent = `Selected color ${colorInput.value}.`;
});
window.addEventListener("pagehide", () => stopCamera());
render();
