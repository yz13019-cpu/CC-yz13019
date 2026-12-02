let classifier;
let imageModelURL = new URL("./model-type/model.json", document.baseURI).href;
let video;
let label = "";
let note = "";

async function setup() {
  classifier = await ml5.imageClassifier(imageModelURL);

  let preview = createCanvas(800, 600);
  preview.parent("preview");

  video = createCapture(VIDEO);
  video.size(800, 600);
  video.hide();

  classifier.classifyStart(video, gotResult);
}

function draw() {
  image(video, 0, 0);

  noStroke();
  fill(0, 204);
  rect(0, height - 120, width, 120);

  fill(255);
  textSize(32);
  text(label, 20, height - 84);

  textSize(18);
  text(note, 20, height - 74, width - 40, 66);
}

function gotResult(results) {
  label = results[0].label;

  if (label === "Green") {
    note = "Some ripe green varieties taste tart and tangy and work in salsa. An unripe red tomato can also look green, so check the variety if you can.";
  } else if (label === "Flat Red") {
    note = "A wide slicing tomato, such as a beefsteak, is often juicy and meaty. Try it in thick slices for a sandwich or salad.";
  } else if (label === "Long Red") {
    note = "Plum types such as Roma usually have firmer flesh and less juice than slicing tomatoes, so they work well in thicker sauces.";
  }
}
