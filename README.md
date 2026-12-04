# Sketch Race

The **Play Together** game picker includes Sketch Race, **How Well Do You Know
Me?**, **Memory Match**, and **Same Brain**. Pick a game when creating a room.
Your partner joins the game you selected by entering your room code.
Choose **Hard** when creating a room for a separate set of drawing prompts, a
12-pair Memory Match board, or longer quizzes with six choices per question.
If you each created a room, one player can tap **Reset room** from the waiting
screen and join the other's room. After a match, both players can tap
**Play again** to start a fresh match using the same code.

[Partner Doodles for Android](android-widget/README.md) adds a home-screen
widget for sharing sketches outside a match.

Two players compete to finish the same sequence of three drawing prompts. Each
player advances when the drawing judge recognizes their sketch. A missed guess
keeps the player on the same prompt so they can add detail and try again.

## Play on this computer

Run this command in PowerShell from the parent project folder with Node.js 22
or later installed.

```powershell
node .\sketch-race\server.mjs
```

Open [Sketch Race](http://127.0.0.1:4173/) in two browser tabs or windows. One
player creates a room and shares the six-character code. The other enters the code
and joins. Draw with a finger, stylus, or mouse, then choose **Check drawing**.
During the match, each player can see the other player's current sketch update
as they draw. After the match, both players can review the submitted drawings.
The judge compares the shape of your sketch with labeled examples. Classic can
pick from 12 prompts. Hard uses six exclusive prompts: eyeglasses, guitar,
helicopter, hourglass, butterfly, and snowflake. You can retry the same round
when the judge guesses a different category.
The classifier runs locally using the bundled examples.

## Play on two devices on the same Wi-Fi

Run the server on the computer that will host the game.

```powershell
$env:SKETCH_HOST = '0.0.0.0'
node .\sketch-race\server.mjs
```

Both players open the host computer's local network address with port `4173`.
For example, if the host address is `192.168.1.20`, open
`http://192.168.1.20:4173/`. If Windows prompts for firewall access, use the
trusted private network. Rooms and progress are held in memory and reset when
the server restarts.

## Test the race

```powershell
node --test .\sketch-race\game.test.mjs
```

The test uses a scripted judge to verify room creation, joining, retries,
independent progress, and the winner.

## Drawing examples

`quickdraw-samples.json` contains simplified stroke coordinates from Google's
[Quick, Draw! Dataset](https://github.com/googlecreativelab/quickdraw-dataset),
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Only the recognized drawings and their category labels are included.
The classifier uses 100 examples per category. Tests on 20 separate drawings
per prompt yielded 191 correct guesses out of 240 for Classic and 97 out of
120 for the six Hard prompts.
