// Browser libraries for turning pictures into schedule drafts.
let modelURL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
let ocrURL = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";

// Each column uses the same eight notes, from low Do to high Do.
let pitches = [
  { name: "Do", frequency: 261.63},
  { name: "Re", frequency: 293.66},
  { name: "Mi", frequency: 329.63},
  { name: "Fa", frequency: 349.23},
  { name: "Sol", frequency: 392},
  { name: "La", frequency: 440},
  { name: "Ti", frequency: 493.88},
  { name: "Do ↑", frequency: 523.25}
];
let minutesPerSlot = 10;
let minutesPerDay = 24 * 60;
let slotCount = minutesPerDay / minutesPerSlot;
let guideKey = "focus-mosaic-first-guide-v1";
let guideStage = "";
let guide, guideMessage;
let scheduleKey = "focus-mosaic-daily-schedules-v1";
let monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let mosaic, score, addButton, playButton, progress;
let toolbar, activityForm, formResult;
let activityInput, startInput, endInput, colorInput, saveButton;
let scanTools, scanInput, scanPreview, scanResult;
let camera, cameraButton, takePhotoButton, pipeline, ocrLibrary;
let scanNumber = 0;

let schedules = [];
let dots = [];
let scheduledSlots = [];
let today, lastMinute = -1;
let editorDay, editingId;

let notes = [];
let playbackSlots = [];
let playing = false;
let startingPlayback = false;
let playingColumn = -1;
let playbackIndex = 0;
let nextNoteTime = 0;
let beatLength = 0.4;

function setup() {
  noCanvas();
  mosaic = select("#mosaic");
  score = select("#score-grid");
  addButton = select("#add-activity");
  playButton = select("#play");
  progress = select("#day-progress");
  toolbar = select("#tools");
  activityForm = select("#activity-form");
  formResult = select("#form-result");
  activityInput = select("#activity");
  startInput = select("#start-time");
  endInput = select("#end-time");
  colorInput = select("#activity-color");
  saveButton = select("#save-activity");

  scanTools = select("#scan-tools");
  scanPreview = select("#scan-preview");
  scanResult = select("#scan-result");
  cameraButton = select("#open-camera");
  takePhotoButton = select("#take-photo");
  scanInput = createFileInput(readPhoto);
  scanInput.parent(scanTools);
  scanInput.attribute("accept", "image/*");
  scanInput.hide();

  addButton.mouseClicked(toggleEditor);
  playButton.mouseClicked(togglePlayback);
  activityForm.elt.addEventListener("submit", saveSchedule);
  select("#choose-photo").mouseClicked(choosePhoto);
  cameraButton.mouseClicked(openCamera);
  takePhotoButton.mouseClicked(takePhoto);

  schedules = readSchedules();
  sizeGrid();
  makeDots();
  updateClock();
  guide = select("#first-guide").elt;
  guideMessage = select("#guide-message").elt;
  select("#skip-guide").mouseClicked(finishGuide);
  if (!guideFinished()) showGuide("now");
}

// Read the same list that saveSchedule writes to this browser.
function readSchedules() {
  try {
    let saved = localStorage.getItem(scheduleKey);
    if (saved === null) return [];
    let list = JSON.parse(saved);
    if (Array.isArray(list)) return list;
    return [];
  } catch (error) {
    return [];
  }
}

// Week 5 time: year(), month(), and day() give today's date. nf() pads the digits.
function dayKey() {
  return year() + "-" + nf(month(), 2, 0) + "-" + nf(day(), 2, 0);
}

function clockLabel(minutes) {
  return nf(floor(minutes / 60), 2, 0) + ":" + nf(minutes % 60, 2, 0);
}

function timeMinutes(value) {
  let parts = value.split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function windowResized() {
  sizeGrid();
  positionGuide();
}

function sizeGrid() {
  let narrow = window.matchMedia("(max-width: 700px)").matches;
  let columns = narrow ? pitches.length : slotCount / pitches.length;
  let rows = slotCount / columns;
  let target = sqrt(windowWidth * windowHeight / (4 * slotCount));
  let step = min(target, (windowWidth - 96) / columns, (windowHeight - 144) / rows);
  mosaic.elt.style.setProperty("--step", (max(8, round(step)) * 2 / 3) + "px");
}

// One Dot object owns one ten-minute circle, in the same way Week 10 wraps a button in a class.
class Dot {
  constructor(_slot) {
    this.slot = _slot;
    this.pitch = pitches[_slot % pitches.length];
    this.button = createButton("");
    this.button.attribute("type", "button");
    this.button.parent(score);
    this.button.mouseClicked(function () {
      openSlot(_slot);
    });
    this.button.elt.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      let item = displayActivity(_slot);
      openEditor(item ? item.id : "", _slot);
    });
  }

  // Set the look, label, and tooltip of this circle for the current minute.
  update(nowSlot) {
    let circle = this.button;
    let slot = this.slot;
    let start = slot * minutesPerSlot;
    let item = displayActivity(slot);
    let label = clockLabel(start) + "–" + clockLabel(start + minutesPerSlot) + " · " + this.pitch.name;
    circle.class("circle");
    circle.elt.style.color = "";
    if (slot < nowSlot && !item) circle.addClass("elapsed");
    if (slot === nowSlot) {
      circle.addClass("now");
      circle.attribute("aria-current", "time");
      label += " · Now";
    } else {
      circle.elt.removeAttribute("aria-current");
    }
    if (item) {
      // The orange dot shows the current time, even when it contains a schedule.
      if (slot !== nowSlot) {
        circle.addClass(item.completedAt ? "completed" : "pending");
        circle.style("color", item.color);
      }
      let names = [];
      for (let activity of scheduledSlots[slot]) names.push(activity.label);
      label += " · " + names.join(", ");
    }
    if (item && slot !== nowSlot && floor(slot / pitches.length) === playingColumn) circle.addClass("playing");
    circle.attribute("aria-label", label);
    if (item) {
      let details = [];
      for (let entry of scheduledSlots[slot]) {
        details.push(clockLabel(entry.start) + "–" + clockLabel(entry.end) + " · " + entry.label);
      }
      circle.attribute("title", details.join("\n") + "\nRight-click to edit");
    } else {
      circle.elt.removeAttribute("title");
    }
  }
}

function makeDots() {
  // Make each dot once, in time order. CSS arranges the same list for each screen.
  for (let slot = 0; slot < slotCount; slot++) {
    dots.push(new Dot(slot));
  }
}

function updateClock() {
  // Week 5 time: hour() and minute() read the clock.
  let todayKey = dayKey();
  let nowMinute = hour() * 60 + minute();
  if (todayKey === today && nowMinute === lastMinute) return;

  let newDay = todayKey !== today;
  today = todayKey;
  lastMinute = nowMinute;
  if (newDay) {
    if (playing) stopScore();
    collectSlots();
  }

  progress.elt.textContent = monthNames[month() - 1] + " " + day();
  updateCircles();
  positionGuide();
}

// A schedule fills every ten-minute slot it touches.
function collectSlots() {
  scheduledSlots = [];
  for (let slot = 0; slot < slotCount; slot++) scheduledSlots.push([]);

  for (let item of schedules) {
    if (item.date !== today) continue;
    let firstSlot = floor(item.start / minutesPerSlot);
    let endSlot = ceil(item.end / minutesPerSlot);
    for (let slot = firstSlot; slot < endSlot; slot++) scheduledSlots[slot].push(item);
  }
  renderPlaybackButton();
}

function displayActivity(slot) {
  let items = scheduledSlots[slot];
  // If schedules overlap, show an unfinished one first.
  for (let item of items) {
    if (!item.completedAt) return item;
  }
  return items[0];
}

function updateCircles() {
  let nowSlot = floor(lastMinute / minutesPerSlot);
  for (let i = 0; i < dots.length; i++) {
    dots[i].update(nowSlot);
  }
}

// Open the form, or complete an activity by clicking one of its dots.
function toggleEditor() {
  if (!toolbar.elt.inert) {
    closeEditor();
    return;
  }
  openEditor("", floor(lastMinute / minutesPerSlot));
}

function openSlot(slot) {
  let item = displayActivity(slot);
  if (!item || !toolbar.elt.inert) {
    if (!toolbar.elt.inert) showSchedule(item ? item.id : "", slot);
    return;
  }
  let completedAt = null;
  if (!item.completedAt) completedAt = new Date().toISOString();

  let updated = [];
  for (let entry of schedules) {
    if (entry.id === item.id) {
      let completed = Object.assign({}, entry);
      completed.completedAt = completedAt;
      updated.push(completed);
    } else {
      updated.push(entry);
    }
  }
  if (storeSchedules(updated) && completedAt) previewNote(slot);
}

function openEditor(id, slot) {
  if (playing) stopScore();
  editorDay = today;
  mosaic.addClass("drawer-open");
  toolbar.elt.inert = false;
  addButton.html("×");
  addButton.attribute("aria-expanded", "true");
  addButton.attribute("aria-label", "Close schedule editor");
  addButton.attribute("title", "Close schedule editor");
  showSchedule(id, slot);
  if (guideStage === "now" && !id) showGuide("editor");
  activityInput.elt.focus({ preventScroll: true });
}

function closeEditor() {
  if (guideStage === "editor") showGuide("now");
  clearScan();
  mosaic.removeClass("drawer-open");
  toolbar.elt.inert = true;
  addButton.html("+");
  addButton.attribute("aria-expanded", "false");
  addButton.attribute("aria-label", "Add or edit a schedule");
  addButton.attribute("title", "Add or edit a schedule");
  if (toolbar.elt.contains(document.activeElement) || document.activeElement === document.body) {
    addButton.elt.focus({ preventScroll: true });
  }
}

function keyPressed() {
  if (keyCode === ESCAPE && !toolbar.elt.inert) {
    closeEditor();
    return false;
  }
}

function findSchedule(id) {
  for (let item of schedules) {
    if (item.id === id) return item;
  }
}

function showSchedule(id, slot) {
  clearScan();
  formResult.elt.textContent = "";
  editingId = id;
  let item = findSchedule(id);

  let start = item ? item.start : slot * minutesPerSlot;
  let end = item ? item.end : start + minutesPerSlot;
  startInput.value(clockLabel(start));
  endInput.value(clockLabel(end % minutesPerDay));
  let color = "#87b5da";
  if (item && /^#[0-9a-f]{6}$/i.test(item.color)) color = item.color;
  activityInput.value(item ? item.label : "");
  colorInput.value(color);
  saveButton.html(item ? "Save changes" : "Save schedule");
}

function saveSchedule(event) {
  event.preventDefault();
  let label = activityInput.value().trim();
  let start = timeMinutes(startInput.value());
  let end = timeMinutes(endInput.value()) || minutesPerDay;
  if (!label || end <= start) {
    formResult.elt.textContent = !label ? "Enter an activity." :
      "End time must be after start time. Use 00:00 for the end of the day.";
    return;
  }

  let previous = findSchedule(editingId);
  let item = {
    id: previous ? previous.id : "schedule-" + crypto.getRandomValues(new Uint32Array(2)).join("-"),
    date: editorDay,
    label: label,
    start: start,
    end: end,
    color: colorInput.value(),
    completedAt: null
  };

  if (previous) {
    item.completedAt = previous.completedAt;
    if (previous.previousIndex !== undefined) item.previousIndex = previous.previousIndex;
  }

  let updated = [];
  for (let entry of schedules) {
    if (entry.id !== item.id) updated.push(entry);
  }
  updated.push(item);
  if (!storeSchedules(updated)) return;
  if (guideStage === "editor" && !previous) {
    showGuide("play");
    highlightNewSchedule(item);
  }
  closeEditor();
}

function storeSchedules(updated) {
  try {
    localStorage.setItem(scheduleKey, JSON.stringify(updated));
  } catch (error) {
    formResult.elt.textContent = "Could not save schedules in this browser.";
    return false;
  }
  if (playing) stopScore();
  schedules = updated;
  collectSlots();
  updateCircles();
  return true;
}

async function previewNote(slot) {
  try {
    await startAudio();
    if (!playing) playNote(slot % pitches.length, 0.14);
  } catch (error) {
    console.warn("Could not play the completion note.", error);
  }
}

// Photo upload and camera
function clearScan() {
  stopCamera();
  scanNumber++;
  scanPreview.elt.removeAttribute("src");
  scanPreview.elt.hidden = true;
  scanResult.elt.textContent = "";
}

function choosePhoto() {
  scanInput.elt.value = "";
  scanInput.elt.click();
}

function readPhoto(file) {
  if (file.type === "image") describeFrame(file.data);
}

function openCamera() {
  if (camera) {
    stopCamera();
    return;
  }
  let capture = createCapture({ video: { facingMode: "environment" }, audio: false }, function (stream) {
    if (camera === capture) takePhotoButton.elt.hidden = false;
    else for (let track of stream.getTracks()) track.stop();
  });
  camera = capture;
  camera.parent(scanTools);
  camera.id("scan-camera");
  camera.attribute("aria-label", "Camera preview");
  cameraButton.html("Close camera");
}

function stopCamera() {
  if (!camera) return;
  let stream = camera.elt.srcObject;
  if (stream) {
    for (let track of stream.getTracks()) track.stop();
  }
  camera.remove();
  camera = undefined;
  cameraButton.html("Open camera");
  takePhotoButton.elt.hidden = true;
}

// Week 13 Transformers example: capture one frame and send its JPEG to the model.
function takePhoto() {
  let frame = camera.get();
  describeFrame(frame.canvas.toDataURL("image/jpeg"));
}

async function loadCaptionModel() {
  let module = await import(modelURL);
  return module.pipeline("image-to-text", "Xenova/vit-gpt2-image-captioning", { dtype: "q8" });
}

async function describeFrame(imageURL) {
  stopCamera();
  scanPreview.attribute("src", imageURL);
  scanPreview.elt.hidden = false;
  scanResult.elt.textContent = "Reading image…";
  // Opening another draft invalidates a scan that is still running.
  scanNumber++;
  let number = scanNumber;
  let originalText = activityInput.value();
  if (await readScheduleImage(imageURL, number) || number !== scanNumber) return;
  try {
    if (!pipeline) {
      pipeline = loadCaptionModel().catch(function (error) {
        pipeline = undefined;
        throw error;
      });
    }
    let model = await pipeline;
    if (number !== scanNumber) return;
    let result = await model(imageURL);
    if (number !== scanNumber) return;

    let caption = result[0].generated_text;
    let suggestion = suggestedActivity(caption);
    scanResult.elt.textContent = "Model sees: " + caption + ". Suggested: " + suggestion + ".";
    if (activityInput.value() === originalText) activityInput.value(suggestion);
  } catch (error) {
    if (number === scanNumber) {
      scanResult.elt.textContent = "Could not read the image. Try again or enter the activity.";
    }
    console.warn("Image recognition failed.", error);
  }
}

function loadScheduleReader() {
  if (ocrLibrary) return ocrLibrary;
  ocrLibrary = new Promise(function (resolve, reject) {
    let script = document.createElement("script");
    script.src = ocrURL;
    script.onload = resolve;
    script.onerror = function () {
      script.remove();
      ocrLibrary = undefined;
      reject(new Error("Could not load the schedule image reader."));
    };
    document.head.append(script);
  });
  return ocrLibrary;
}

async function readScheduleImage(imageURL, number) {
  let original = { label: activityInput.value(), start: startInput.value(), end: endInput.value() };
  let worker;
  try {
    await loadScheduleReader();
    if (number !== scanNumber) return;
    worker = await window.Tesseract.createWorker(["eng", "chi_sim"]);
    if (number !== scanNumber) return;
    let result = await worker.recognize(imageURL);
    if (number !== scanNumber) return;
    let draft = scheduleFromText(result.data.text);
    if (!draft) return false;
    if (startInput.value() === original.start) startInput.value(draft.start);
    if (endInput.value() === original.end) endInput.value(draft.end);
    if (draft.label && activityInput.value() === original.label) activityInput.value(draft.label);
    scanResult.elt.textContent = "Found " + draft.start + "–" + draft.end + ". Review the draft before saving.";
    return true;
  } catch (error) {
    console.warn("Schedule image recognition failed.", error);
  } finally {
    if (worker) await worker.terminate();
  }
}

function scheduleFromText(text) {
  let lines = [];
  for (let line of text.normalize("NFKC").split(/\r?\n/)) {
    let trimmed = line.trim();
    if (trimmed) lines.push(trimmed);
  }
  // Look for one clock range such as 09:30–10:20, then read its activity.
  let timeRange = /(?<!\d)([01]?\d|2[0-3])\s*:\s*([0-5]\d)\s*(?:[-–—~～−至]|\bto\b)\s*([01]?\d|2[0-4])\s*:\s*([0-5]\d)(?!\d)/i;

  for (let i = 0; i < lines.length; i++) {
    let range = lines[i].match(timeRange);
    if (!range) continue;
    let start = Number(range[1]) * 60 + Number(range[2]);
    let end = Number(range[3]) * 60 + Number(range[4]);
    if (end === 0) end = minutesPerDay;
    if (end > minutesPerDay || end <= start) continue;
    let inlineLabel = lines[i].replace(timeRange, " ").replace(/^[\s:|·-]+|[\s:|·-]+$/g, "");
    let label = inlineLabel || lines[i + 1] || lines[i - 1] || "";
    if (timeRange.test(label)) label = "";
    return { start: clockLabel(start), end: clockLabel(end % minutesPerDay), label: label.slice(0, 100) };
  }
}

// Focus Mosaic maps words in the caption to its own activity suggestions.
function suggestedActivity(caption) {
  let objects = [
    [/\b(mugs?|cups?|glasses|plates?|bowls?|dishes)\b/i, "Wash the dish"],
    [/\b(laptops?|computers?|monitors?|keyboards?)\b/i, "Clean the computer area"],
    [/\b(phones?|cellphones?|smartphones?)\b/i, "Check messages on the phone"],
    [/\b(books?|notebooks?|textbooks?)\b/i, "Read or review the book"],
    [/\b(tomato(?:es)?|apples?|carrots?|vegetables?|fruit)\b/i, "Wash the produce"],
    [/\b(plants?|houseplants?|seedlings?)\b/i, "Check if the plant needs water"],
    [/\b(clothes|shirts?|socks?|laundry)\b/i, "Sort the laundry"],
    [/\b(keys?|wallets?)\b/i, "Put the item back in its usual place"]
  ];
  for (let i = 0; i < objects.length; i++) {
    if (objects[i][0].test(caption)) return objects[i][1];
  }
  return "Check what to do with the item";
}

async function startAudio() {
  let audio = getAudioContext();
  if (audio.state === "suspended") await audio.resume();
}

// Week 10 sound synthesis: set the oscillator type, pitch, and volume.
function playNote(row, level) {
  stopNote(row);
  let note = new p5.Oscillator();
  note.setType("sine");
  note.freq(pitches[row].frequency);
  note.amp(0);
  note.start();
  note.amp(level, 0.025);
  notes[row] = note;
  setTimeout(function () {
    if (notes[row] === note) note.amp(0, 0.06);
  }, 220);
  setTimeout(function () {
    if (notes[row] === note) stopNote(row);
  }, 290);
}

function stopNote(row) {
  if (notes[row]) {
    notes[row].amp(0);
    notes[row].stop();
    notes[row] = undefined;
  }
}

function renderPlaybackButton() {
  let label = playing ? "Stop playback" : "Play score";
  playButton.html(playing ? "■" : "▶");
  playButton.attribute("aria-label", label);
  playButton.attribute("title", label);
  let hasNotes = false;
  for (let items of scheduledSlots) {
    if (items.length > 0) hasNotes = true;
  }
  playButton.elt.disabled = startingPlayback || !hasNotes;
}

async function togglePlayback() {
  if (playing) {
    stopScore();
    return;
  }

  startingPlayback = true;
  renderPlaybackButton();
  try {
    await startAudio();
    playbackSlots = [];
    // Include a column once if at least one of its eight dots has an activity.
    let columnCount = slotCount / pitches.length;
    for (let column = 0; column < columnCount; column++) {
      let firstSlot = column * pitches.length;
      for (let row = 0; row < pitches.length; row++) {
        if (scheduledSlots[firstSlot + row].length > 0) {
          playbackSlots.push(column);
          break;
        }
      }
    }
    playbackIndex = 0;
    nextNoteTime = getAudioContext().currentTime;
    playing = playbackSlots.length > 0;
    if (playing && guideStage === "play") finishGuide();
    if (playing && !toolbar.elt.inert) closeEditor();
  } catch (error) {
    console.warn("Could not start playback.", error);
  } finally {
    startingPlayback = false;
    renderPlaybackButton();
  }
}

function draw() {
  // The progress follows the wall clock, while sound uses the audio clock.
  if (frameCount % 30 === 0) updateClock();
  if (!playing) return;
  let time = getAudioContext().currentTime;
  if (time < nextNoteTime) return;
  if (playbackIndex === playbackSlots.length) {
    stopScore();
    return;
  }
  playingColumn = playbackSlots[playbackIndex];
  playbackIndex++;
  nextNoteTime = time + beatLength;
  let first = playingColumn * pitches.length;
  for (let row = 0; row < pitches.length; row++) {
    if (scheduledSlots[first + row].length) playNote(row, 0.10);
  }
  updateCircles();
  dots[first].button.elt.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function stopScore() {
  playing = false;
  playingColumn = -1;
  for (let row = 0; row < pitches.length; row++) stopNote(row);
  renderPlaybackButton();
  updateCircles();
}

// First-use tips
function guideFinished() {
  try {
    return localStorage.getItem(guideKey) === "yes";
  } catch (error) {
    return false;
  }
}

function showGuide(stage) {
  let messages = {
    now: "Each dot is 10 minutes. The orange dot is now. Use + to add your first activity.",
    editor: "Try planning something small, like 20 minutes to sketch an idea.",
    play: "Press play to hear your schedule. Dots in the same column sound together."
  };
  guideStage = stage;
  guide.dataset.stage = stage;
  if (stage === "editor") toolbar.elt.prepend(guide);
  else mosaic.elt.append(guide);
  guideMessage.textContent = messages[stage];
  guide.hidden = false;
  positionGuide();
}

function positionGuide() {
  if (guideStage !== "now" && guideStage !== "play") return;
  let height = guide.offsetHeight;
  if (guideStage === "now") {
    let grid = score.elt.getBoundingClientRect();
    let dot = dots[0].button.elt.getBoundingClientRect();
    guide.style.left = dot.left + "px";
    guide.style.top = (grid.top - height - 12) + "px";
    return;
  }

  let box = playButton.elt.getBoundingClientRect();
  let width = guide.offsetWidth;
  guide.style.left = max(16, min(windowWidth - width - 16, box.right - width)) + "px";
  guide.style.top = max(16, min(windowHeight - height - 16, box.top - height - 12)) + "px";
}

function finishGuide() {
  guideStage = "";
  guide.hidden = true;
  try {
    localStorage.setItem(guideKey, "yes");
  } catch (error) {
    console.warn("Could not save the guide preference.", error);
  }
}

function highlightNewSchedule(item) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let start = floor(item.start / minutesPerSlot);
  let end = ceil(item.end / minutesPerSlot);
  for (let slot = start; slot < end; slot++) {
    let dot = dots[slot].button.elt;
    if (!dot.classList.contains("now")) {
      dot.animate([{ filter: "brightness(1.6)" }, { filter: "brightness(1)" }], 700);
    }
  }
}