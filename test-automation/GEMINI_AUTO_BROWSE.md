# Testing with Gemini in Chrome (auto browse)

Gemini in Chrome can click through the app like a real person. Use it on the **local test site
only**: fake people, a throwaway database, nothing real can break and no real member sees anything.
Never point it at the live site.

## 1. Start the test site (or ask Claude to)

In Git Bash, from `test-automation/two-bots` (after `npm install` in `server/` and `client/`):

```
export NODE_PATH="$(cd ../../server && pwd)/node_modules"
node run-all.cjs --serve      # leave this running
```

Then in a second Git Bash window, same folder and same `export` line:

```
node seed-people.cjs          # adds the five fake members
```

The site is at http://localhost:5175. The fake members (all friends with each other):

| Email | Who |
|---|---|
| anna.test@gmu.edu | member |
| ben.test@gmu.edu | member |
| cara.test@gmu.edu | member |
| dev.test@gmu.edu | member |
| ada.test@gmu.edu | admin |

The password for all five is the fixture password in `two-bots/seed-people.cjs`. You type it in
the prompt yourself when you paste it.

Stopping `run-all` wipes everything, so every run starts clean.

## 2. Open Gemini in Chrome and paste one task at a time

Each task below is one prompt. Your plan gives you a limited number of tasks a day. Run them in
order, because later ones use what earlier ones made. Replace `PASSWORD` with the fixture password.

### Task 1: a member's first visit and a group chat

```
You are testing a badminton club web app as a new student. Only use http://localhost:5175 and do not
open any other website. Do not type anything into a real account.

1. Go to http://localhost:5175 and sign in as anna.test@gmu.edu with password PASSWORD.
2. Visit every page in the menu (Home, Community, Players, Tournaments, Messages) and note anything
   that looks broken, confusing, cut off, or slow.
3. In Messages, make a new group called "Gemini test" with Ben Cho and Cara Diaz.
4. Send three messages in it, including one that is very long (at least 300 characters) and one with
   an emoji.
5. Open the group's settings: rename it to "Gemini test 2", turn Mute on and off, then close settings.
6. Sign out.

At the end, give me a numbered list of every problem you saw: the page, what you did, what you
expected, and what happened. Say "no problems" for steps that worked.
```

### Task 2: the other members reply, report and leave

```
Only use http://localhost:5175. Do not open any other website.

1. Sign in as ben.test@gmu.edu with password PASSWORD. Open Messages and the group "Gemini test 2".
   Check you can see Anna's three messages and her name above them. Reply "I'm in".
2. Long-press or right-click one of Anna's messages and report it with the reason "Testing reports".
3. Sign out. Sign in as cara.test@gmu.edu with password PASSWORD. Open the same group, check you
   see Ben's reply and "Seen by", then leave the group from its settings.
4. Sign out.

List every problem you saw, as in task 1.
```

### Task 3: the admin reviews the report

```
Only use http://localhost:5175. Do not open any other website.

1. Sign in as ada.test@gmu.edu with password PASSWORD.
2. Open Admin, then Group chats. Find the reported message from task 2. Check you can see who
   reported it and why.
3. Open "Read the group", give the reason "Checking a report", and look at the messages.
4. Remove (censor) the reported message, then close the group.
5. Sign out, sign in as anna.test@gmu.edu and check the message now shows as removed.

List every problem you saw, as in task 1.
```

### Task 4: phone size

```
Only use http://localhost:5175. Do not open any other website.

Make the Chrome window as narrow as it will go (about phone width), then sign in as
dev.test@gmu.edu with password PASSWORD and repeat task 1 steps 2 to 5, with a group called "Phone
test" with Anna and Ben. Check that buttons are easy to tap, nothing is cut off, the keyboard does not
cover the message box, and the Back button closes one screen at a time.

List every problem you saw, as in task 1.
```

## 3. Send the results to Claude

Paste Gemini's lists to Claude. Claude checks each one against the code before fixing anything,
because a list from Gemini can be wrong.
