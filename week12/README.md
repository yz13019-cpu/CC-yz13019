# Week 12 · Tomato Check

This week, I used machine learning to design a tool that helps people recognize different shapes and colors of tomatoes. In my daily life, I find that there are many kinds of tomatoes, and the kind I use can change the taste of my dishes.

When I make tomato and eggs, I find that flat, round tomatoes work better. The long tomatoes I tried stayed firmer after cooking and still tasted a little raw.

| Class | What it looks like | Training images |
| --- | --- | --- |
| Green | <img src="images/green.jpg" alt="Green tomato" width="120"> | 859 |
| Flat Red | <img src="images/flat-red.jpg" alt="Flat Red tomato" width="120"> | 866 |
| Long Red | <img src="images/long-red.jpg" alt="Long Red tomato" width="120"> | 880 |

During testing, I found that the green tomato was much easier to recognize than the other two kinds. The flat and long tomatoes were sometimes hard to tell apart because both looked round when the camera saw them from above. To tell Flat Red and Long Red apart, I needed to show the side of the tomato to the camera.

I also wanted to recognize small tomatoes. When I tried a small tomato and a much larger one with a similar shape, the model had trouble telling them apart. A small tomato can look big when I hold it close to the camera.

If I develop this project further, I would like to use the hand holding the tomato as a reference for size. I could use `handPose()` and `dist()` to measure the distance from the base of the index finger to the base of the little finger. Once the program can find the edges of the tomato, I could divide its width by the palm width in the same camera frame. This could help the tool tell small and large tomatoes apart even when they have a similar shape.
