let modelURL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
let pitches = [
  { name: "Do ↑", frequency: 523.25 },
  { name: "Ti", frequency: 493.88 },
  { name: "La", frequency: 440 },
  { name: "Sol", frequency: 392 },
  { name: "Fa", frequency: 349.23 },
  { name: "Mi", frequency: 329.63 },
  { name: "Re", frequency: 293.66 },
  { name: "Do", frequency: 261.63 },
  { name: "Ti ↓", frequency: 246.94 }
];
let rowColors = ["#963b5e", "#b94b69", "#2b80a4", "#867c27", "#a84360", "#dc542c", "#837a73", "#1e708b", "#d4a42e"];
let boardKey = "focus-mosaic-board-v1";
let tutorialKey = "focus-mosaic-center-tutorial-finished";

let mosaic, score, viewport, toolbar, toolbarButton, playButton;
let activityForm, activityInput, colorInput, saveButton;
let chooseCircleHint, slotLabel, activityState;
let scanButton, scanTools, scanInput, scanPreview, scanResult;
let camera, cameraButton, takePhotoButton, pipeline;
let activities = [];
let circles = [];
let columns = 0;
let selectedSlot;
let guideSlot;
let tutorialActivity;
let scanNumber = 0;

let notes = [];
let playing = false;
let currentBeat = -1;
let lastBeat = 0;
let startTime;
let beatLength = 0.4;

function setup() {
  noCanvas();
  mosaic = select("#mosaic");
  score = select("#score-grid");
  viewport = select("#score-viewport");
  toolbar = select("#tools");
  toolbarButton = select("#hide-tools");
  playButton = select("#play");
  activityForm = select("#activity-form");
  activityInput = select("#activity");
  colorInput = select("#activity-color");
  saveButton = select("#save-activity");
  chooseCircleHint = select("#choose-circle");
  slotLabel = select("#slot-label");
  activityState = select("#activity-state");
  scanButton = select("#scan");
  scanTools = select("#scan-tools");
  scanPreview = select("#scan-preview");
  scanResult = select("#scan-result");
  cameraButton = select("#open-camera");
  takePhotoButton = select("#take-photo");

  scanInput = createFileInput(readPhoto);
  scanInput.parent(scanTools);
  scanInput.attribute("accept", "image/*");
  scanInput.hide();

  toolbarButton.mouseClicked(toggleToolbar);
  playButton.mouseClicked(togglePlayback);
  scanButton.mouseClicked(toggleScan);
  select("#choose-photo").mouseClicked(choosePhoto);
  cameraButton.mouseClicked(openCamera);
  takePhotoButton.mouseClicked(takePhoto);
  activityForm.elt.addEventListener("submit", saveActivity);

  activities = loadActivities();
  if (localStorage.getItem(tutorialKey) === "yes") {
    mosaic.elt.removeAttribute("data-tutorial");
  }

  renderGrid();
  renderActivity();
  renderPlaybackButton();
}

function windowResized() {
  renderGrid();
}

function keyPressed() {
  if (keyCode === ESCAPE && !mosaic.attribute("data-tutorial") && !toolbar.elt.inert) {
    setToolbar(false);
    toolbarButton.elt.focus();
  }
}

// Bring the earlier calendar's activities into the single board once.
function loadActivities() {
  let saved = localStorage.getItem(boardKey);
  if (saved !== null) return JSON.parse(saved);

  let oldBoard = JSON.parse(localStorage.getItem("focus-mosaic-calendar-v1") || "[]");
  let board = [];
  let oldTutorial = localStorage.getItem("focus-mosaic-tutorial-finished") === "yes";
  let occupied = [];
  let repeated = [];

  for (let item of oldBoard) {
    if (Number.isInteger(item.slot) && item.slot >= 0 && item.slot < 64) {
      item.row = Math.floor(item.slot / 8);
      item.beat = item.slot % 8;
    }
    if (oldTutorial && item.row === 0 && item.beat === 0 && item.completedAt) {
      oldTutorial = false;
      continue;
    }
    delete item.slot;
    if (!Number.isInteger(item.row) || item.row < 0 || item.row >= pitches.length) item.row = 0;
    if (!Number.isInteger(item.beat) || item.beat < 0) item.beat = 0;
    let position = item.beat * pitches.length + item.row;
    if (occupied[position]) repeated.push(item);
    else occupied[position] = true;
    board.push(item);
  }

  for (let item of repeated) {
    while (occupied[item.beat * pitches.length + item.row]) item.beat++;
    occupied[item.beat * pitches.length + item.row] = true;
  }

  localStorage.setItem(boardKey, JSON.stringify(board));
  return board;
}

function saveActivities() {
  localStorage.setItem(boardKey, JSON.stringify(activities));
}

function activityAt(row, beat) {
  for (let item of activities) {
    if (item.row === row && item.beat === beat) return item;
  }
}

function slotName(row, beat) {
  return pitches[row].name + " · Beat " + (beat + 1);
}

// Course-style nested loops build the rows and beats of this score.
function renderGrid() {
  let boardWidth = viewport.elt.clientWidth;
  let boardHeight = viewport.elt.offsetHeight;
  let idealStep = Math.min(44, boardHeight * 0.58 / pitches.length);
  let visibleColumns = Math.max(11, Math.ceil(boardWidth / idealStep));
  if (visibleColumns % 2 === 0) visibleColumns++;

  let step = boardWidth / visibleColumns;
  let topSpace = (boardHeight - step * pitches.length) / 2;
  score.style("margin-top", topSpace + "px");
  guideSlot = { row: Math.floor(pitches.length / 2), beat: Math.floor(visibleColumns / 2) };
  if (mosaic.attribute("data-tutorial") === "edit") selectedSlot = guideSlot;

  let columnCount = visibleColumns;
  for (let item of activities) columnCount = Math.max(columnCount, item.beat + 1);
  if (selectedSlot) columnCount = Math.max(columnCount, selectedSlot.beat + 1);
  if (columnCount % 2 === 0) columnCount++;
  score.style("width", step * columnCount + "px");

  if (columnCount !== columns) {
    columns = columnCount;
    score.html("");
    circles = [];
    for (let row = 0; row < pitches.length; row++) {
      let rowElement = createDiv("");
      rowElement.addClass("score-row");
      rowElement.parent(score);
      for (let beat = 0; beat < columns; beat++) {
        let circle = createButton("");
        circle.attribute("type", "button");
        circle.parent(rowElement);
        circle.mouseClicked(function () {
          selectCircle(row, beat);
        });
        circles.push(circle);
      }
    }
  }
  for (let circle of circles) {
    circle.style("width", step + "px");
    circle.style("height", step + "px");
  }
  updateCircles();
}

function updateCircles() {
  let stage = mosaic.attribute("data-tutorial");
  for (let row = 0; row < pitches.length; row++) {
    for (let beat = 0; beat < columns; beat++) {
      let circle = circles[row * columns + beat];
      let guide = stage && row === guideSlot.row && beat === guideSlot.beat;
      let item = guide ? tutorialActivity : activityAt(row, beat);
      let label = "Empty slot";
      circle.class("circle");

      if (item) {
        circle.addClass(item.completedAt ? "completed" : "pending");
        circle.style("color", item.color);
        label = item.label + (item.completedAt ? ", completed" : ", to do");
        if (beat === currentBeat) circle.addClass("playing");
      } else {
        circle.elt.style.color = "";
      }
      if (guide) {
        circle.addClass("guide");
        if (stage !== "edit") circle.addClass("ripple");
        if (stage === "intro") label = "Start the tutorial";
        if (stage === "complete") label = "Complete " + item.label;
        if (stage === "playing") circle.addClass("playing");
      }

      let selected = !stage && !playing && selectedSlot &&
        selectedSlot.row === row && selectedSlot.beat === beat;
      circle.elt.tabIndex = stage && !guide ? -1 : 0;
      if (stage && !guide) circle.attribute("aria-hidden", "true");
      else circle.elt.removeAttribute("aria-hidden");
      circle.attribute("aria-label", slotName(row, beat) + ", " + label);
      circle.attribute("aria-pressed", selected ? "true" : "false");
    }
  }
}

function renderActivity() {
  chooseCircleHint.elt.hidden = Boolean(selectedSlot);
  activityForm.elt.hidden = !selectedSlot;
  slotLabel.elt.hidden = !selectedSlot;
  activityState.elt.hidden = true;
  if (!selectedSlot) return;

  let item = activityAt(selectedSlot.row, selectedSlot.beat);
  slotLabel.elt.textContent = slotName(selectedSlot.row, selectedSlot.beat);
  activityInput.value(item ? item.label : "");
  colorInput.value(item ? item.color : rowColors[selectedSlot.row]);
  saveButton.html(item ? "Save changes" : "Fill circle");
  if (item) {
    activityState.elt.hidden = false;
    activityState.elt.textContent = item.completedAt ? "Completed" : "To do";
  }
}

function toggleToolbar() {
  setToolbar(toolbar.elt.inert);
}

function setToolbar(open) {
  if (open) mosaic.addClass("drawer-open");
  else {
    mosaic.removeClass("drawer-open");
    stopCamera();
  }
  toolbar.elt.inert = !open;
  let label = open ? "Close toolbar" : "Open toolbar";
  toolbarButton.attribute("aria-label", label);
  toolbarButton.attribute("aria-expanded", open ? "true" : "false");
  toolbarButton.attribute("title", label);
}

async function selectCircle(row, beat) {
  let stage = mosaic.attribute("data-tutorial");
  if (stage) {
    if (row === guideSlot.row && beat === guideSlot.beat) {
      if (stage === "intro") startTutorial();
      if (stage === "complete") completeTutorial();
    }
    return;
  }

  if (playing) stopScore();
  if (!selectedSlot || selectedSlot.row !== row || selectedSlot.beat !== beat) clearScan();
  selectedSlot = { row: row, beat: beat };
  let item = activityAt(row, beat);
  if (item) {
    item.completedAt = item.completedAt ? null : new Date().toISOString();
    saveActivities();
  }
  updateCircles();
  renderActivity();
  setToolbar(true);
  if (item && item.completedAt) {
    await startAudio();
    playNote(row, 0.14);
  }
}

function saveActivity(event) {
  if (event) event.preventDefault();
  let label = activityInput.value().trim();
  if (!label || !selectedSlot) return;

  if (mosaic.attribute("data-tutorial") === "edit") {
    tutorialActivity = { label: label, color: colorInput.value() };
    mosaic.attribute("data-tutorial", "complete");
  } else {
    if (playing) stopScore();
    let item = activityAt(selectedSlot.row, selectedSlot.beat);
    if (!item) {
      item = { row: selectedSlot.row, beat: selectedSlot.beat, completedAt: null };
      activities.push(item);
    }
    item.label = label;
    item.color = colorInput.value();
    saveActivities();
    renderActivity();
  }

  clearScan();
  setToolbar(false);
  updateCircles();
  renderPlaybackButton();
  circles[selectedSlot.row * columns + selectedSlot.beat].elt.focus({ preventScroll: true });
}

function startTutorial() {
  mosaic.attribute("data-tutorial", "edit");
  selectedSlot = guideSlot;
  updateCircles();
  renderActivity();
  activityInput.value("");
  colorInput.value(rowColors[guideSlot.row]);
  saveButton.html("Fill circle");
  setToolbar(true);
  toolbar.elt.focus({ preventScroll: true });
}

async function completeTutorial() {
  mosaic.attribute("data-tutorial", "playing");
  tutorialActivity.row = guideSlot.row;
  tutorialActivity.beat = guideSlot.beat;
  while (activityAt(tutorialActivity.row, tutorialActivity.beat)) tutorialActivity.beat++;
  tutorialActivity.completedAt = new Date().toISOString();
  activities.push(tutorialActivity);
  saveActivities();
  updateCircles();
  renderPlaybackButton();

  await startAudio();
  setTimeout(function () {
    alert("Task complete! ♪");
    playNote(tutorialActivity.row, 0.14);
    setTimeout(finishTutorial, 600);
  }, 30);
}

function finishTutorial() {
  localStorage.setItem(tutorialKey, "yes");
  mosaic.elt.removeAttribute("data-tutorial");
  selectedSlot = undefined;
  renderGrid();
  renderActivity();
  renderPlaybackButton();
  circles[guideSlot.row * columns + guideSlot.beat].elt.focus({ preventScroll: true });
}

function toggleScan() {
  scanTools.elt.hidden = !scanTools.elt.hidden;
  scanButton.attribute("aria-expanded", scanTools.elt.hidden ? "false" : "true");
  if (scanTools.elt.hidden) stopCamera();
}

function clearScan() {
  scanNumber++;
  stopCamera();
  scanTools.elt.hidden = true;
  scanButton.attribute("aria-expanded", "false");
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
  scanResult.elt.textContent = "";
  let number = ++scanNumber;
  let originalText = activityInput.value();
  if (!pipeline) pipeline = loadCaptionModel();
  let model = await pipeline;
  if (number !== scanNumber) return;
  let result = await model(imageURL);
  if (number !== scanNumber) return;

  let caption = result[0].generated_text;
  let suggestion = suggestedActivity(caption);
  scanResult.elt.textContent = "Model sees: " + caption + ". Suggested: " + suggestion + ".";
  if (activityInput.value() === originalText) {
    activityInput.value(suggestion);
    if (mosaic.attribute("data-tutorial") === "edit") saveActivity();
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
  let active = playing || mosaic.attribute("data-tutorial") === "playing";
  let label = active ? "Stop playback" : "Play score";
  playButton.html(active ? "■" : "▶");
  playButton.attribute("aria-label", label);
  playButton.attribute("title", label);
  playButton.elt.disabled = Boolean(mosaic.attribute("data-tutorial")) || activities.length === 0;
}

async function togglePlayback() {
  if (playing) {
    stopScore();
    return;
  }
  await startAudio();
  playing = true;
  lastBeat = 0;
  for (let item of activities) lastBeat = Math.max(lastBeat, item.beat);
  viewport.elt.scrollLeft = 0;
  startTime = getAudioContext().currentTime;
  renderPlaybackButton();
}

function draw() {
  if (!playing) return;
  let beat = Math.floor((getAudioContext().currentTime - startTime) / beatLength);
  if (beat > lastBeat) {
    stopScore();
  } else if (beat !== currentBeat) {
    currentBeat = beat;
    for (let item of activities) {
      if (item.beat === beat) playNote(item.row, 0.10);
    }
    updateCircles();
    let rightEdge = (beat + 1) * score.elt.offsetWidth / columns;
    if (rightEdge > viewport.elt.scrollLeft + viewport.elt.clientWidth) {
      viewport.elt.scrollLeft = rightEdge - viewport.elt.clientWidth;
    }
  }
}

function stopScore() {
  playing = false;
  currentBeat = -1;
  for (let row = 0; row < pitches.length; row++) stopNote(row);
  renderPlaybackButton();
  updateCircles();
}
