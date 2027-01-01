# Campus360: EAA & AoL portal

Enablement of Academic Advancement and Assurance of Learning, for the Center for Management Studies (BBA).
React website, FastAPI backend, MongoDB database. It grew out of Build 02 and covers all 11 steps.

## Start it

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1
```

Open http://localhost:8000. The first run installs what it needs. API documentation is at http://localhost:8000/docs.

You need Python 3.12 or newer, Node 20 or newer, and MongoDB running (`winget install MongoDB.Server`, or put a MongoDB Atlas connection string in `backend/.env` as `MONGO_URL`).

The site starts empty, with no sample data. To practise with made-up people, run `start.ps1 -Demo`. It uses its own database, `eaa_aol_practice`, and never touches real data. Without MongoDB on the computer, it keeps the practice data in memory until you stop it.

### Where people sign in

| Who | Address |
|---|---|
| Students | the address of the site itself. Share this one with students |
| Faculty | `/login/faculty` (or `/faculty-login`) |
| Forums | `/login/forum` (or `/forum-login`) |
| Academic office | `/login/admin` |

There are no sample logins and no sample data on the real site. Faculty add their own students under **My classes**. Made-up people exist only in the practice copy on your own computer (`start.ps1 -Demo`) and in the automatic tests, where every account has the password `sample-pass-2026`, for example `student.a@example.com`.

Admin has a sign-in page of their own, `/login/admin`, and always signs in with a password. To create that login, or change its password, run this on the server in the git copy of the project:

```bash
bash deploy/admin.sh
```

## Database and email on the server

```bash
bash deploy/settings.sh
```

It asks for the MongoDB connection string and the mail account, checks that both work, and restarts the site. What you type stays in `backend/.env` on the server and never goes to GitHub. Gmail needs an app password.

Teachers get an email when a student asks to miss a class or to be confirmed in a forum. Students get two kinds of email: their own login when a teacher adds the class, and the 6-digit code they sign in with. Everything else they see in the bell, unless event emails are switched on (see below). **Admin, Email** says whether it is on and sends a test.

The academic office can also set the email in the portal, under **Admin, Email**: a Google Apps Script, a mail account, or off. New settings are tried first, and the present ones stay when they do not work. What is set there is used instead of `backend/.env`. The key or password is kept encrypted in the database and never shown again. It can only be opened with `SECRET_KEY`, so type it again after that changes.

The mail account has a daily limit. Gmail allows about 500 emails a day and Google Workspace about 2,000, and the logins and the codes count towards it. When the limit is reached, students can still sign in with their password.

### Email through a Google Apps Script

Instead of a mail account, a small script in Google can send the emails. Open `deploy/mail.gs`: the steps are at the top of it. Then put the Web app URL and the key that the script made in **Admin, Email**, or run `bash deploy/settings.sh` and choose 2. Both are checked.

- The emails come from the Google account that owns the script. Use an office account.
- An ordinary Gmail account can email 100 people a day this way, and Google Workspace 1,500. Google can change this.
- The URL alone cannot send anything. Never put the key in GitHub or a chat.
- Event emails to students do not go this way.

### Event emails to students

These are off until `NOTICES_PER_DAY` is more than 0. The same script asks for it, and for the sender that people see. An ordinary mail account cannot carry them. Use a mail service such as Amazon SES (`email-smtp.ap-south-1.amazonaws.com`, port 587), and keep the number below its daily limit, so that logins and codes still go out.

When they are on, the academic office opens an event and presses **Email this event**. Each event goes out once, and a student gets at most two in seven days. The emails wait in the database, so a restart loses none. Every email has a link to stop them, and students can also switch them off under **My account**. Logins and codes always come. **Admin, Event emails** shows what was sent, what waits and what failed, and gives the address for the bounce and complaint reports of Amazon SES (an HTTPS subscription in Amazon SNS). The portal stops writing to those students.

The practice copy never sends email.

## First sign-in

Create the first admin. It asks for the name and email, prints a temporary password once, and asks for a new one at first sign-in:

```powershell
cd backend; .\.venv\Scripts\python -m app.create_admin
```

Then sign in at `/login/admin` and enrol the department. Admins have this page of their own. The Faculty sign-in does not take them.

## Enrol a department

1. **Admin, People**: add each teacher. Each one gets a first password, shown once.
2. **Admin, Courses**: add each subject with its teacher and its semester. Students see the subjects of their own semester first. Leave the semester open for a subject that everyone takes.
3. **Admin, Forums**: create the login of each forum and give it to them.
4. Each class teacher opens **My classes**, then **Add new class**, and chooses the Excel list of the class. The headings can be in any order. Every student needs a name, and an email or a register number. A file with several sections can become several classes.
5. With **Email each student their own login** ticked, every student gets their username and first password by email, each only their own. The class list shows who could not be reached. The teacher can also download the Excel with the usernames and first passwords. They are shown only once. The last column has a message ready for each student. Send every student only their own.
6. Students sign in with their email and register number: a 6-digit code arrives by email and works once, for 10 minutes. Or they use the username and first password, and choose their own password the first time. Then they make a short profile: a picture, four details, their forums and their role in each. Their class teacher confirms it under **My classes**.
7. Forums add their team under **Our team** and post their events.

8. Admin, **Festing teams** (`/committees`): upload the list of students who may go to fests at other colleges (Team, Name, USN, Role). A new upload replaces the teams named in the file.

To try all of this first with made-up people, run `start.ps1 -Demo`.

## Who can do what

| Role | Screens | Can do |
|---|---|---|
| Student | Events, My plans, My library, Forums, My passport | Plan an absence, finish the activities, submit, write what they learned, join forums, take part or volunteer, see letters and certificates |
| Faculty | My classes, Plans, Events, Forums, Faculty desk, AoL register, Insights | Add events to the calendar, add classes and hand out logins, confirm forum members, approve with activities, decline, mark work complete or send it back (only for their own courses), tick the register, issue letters |
| Forum | Our team, Events, Forms, Plans, Forums | Build forms and read the answers, list the president, vice president and every other role, post events, ask for volunteers, open the door screen on the day |
| Admin | All of the staff pages, for every course and class, plus Admin | Add people, courses and forums, switch accounts off, reset passwords, upload the calendar and the committee lists |
| Anyone | Home, Project plan (`/plan`), Verify a letter, a form they got the link of (`/f/…`) | Fill in that form, read how the project is planned, and check that the code on a letter or certificate is genuine |

## Classes, forums and plans

- **My classes** (`/classes`): a teacher sees one tab for each class at the top, here and in the room after signing in, with a **+** to add a class. The open tab shows only that class: its students below, and every forum at the side. Click a forum to see who from this class works in it, its coming events with who takes part, and who was at the past ones. A teacher who takes a subject in someone else's class can add that class too, to look at.
- **Our team** (`/team`): the forum adds its own people and roles. Department and semester come from the student's record. Someone who is not in the portal yet is added by email, and linked when their class is uploaded.
- **Department** (in Admin): the specializations, the format of the assessment plan, who is area chair and program coordinator, the faculty mapping and the timetable. The two lists are Excel files with a format to download. The mapping is shown first and saved only after a second click. It sends each request to the teacher of that section and subject. The timetable fills in the class times of a plan.
- **Outside events**: an event that is not on the calendar goes to the area chair and the program coordinator first. They check the proof on the faculty desk and sign with the signature saved under My account. Then the teachers hear of it. With nobody chosen in Admin, the teacher checks the proof. The office can sign for someone who is away.
- **Open elective and lessons**: tick "open elective" on a course in Admin. When a student changes it, the old and the new teacher are told. Teachers write the lessons covered on the missed days, and the student reads them in My library.
- **Forum events** (`/events`): a forum chooses who an event is for, by semester, by specialization, or only its members. Those students are told in the bell. They take part, or volunteer for a job. The forum can add questions of its own, like a Google Form, and shares the event with a link. Someone who is not signed in sees the poster first, then signs in and comes back to the form. The answers are in the list and in the Excel.
- The forum's coming events are tabs at the top of its room. The **+** opens the calendar, to choose a free day before adding an event.
- **Approval** is optional. **Send for approval** shows the event to the faculty coordinator of the forum and to the academic office, and to no student. They approve it, correct it themselves, or ask for a change. The forum can also press **Post now** at any time without the approval. A form for the event can be shared while it waits.
- On the day the forum opens the door screen, with a QR code and six digits that change every 30 seconds. Checking in stamps the student's passport and makes the certificate.
- **One class at a time**: a teacher chooses a class at the top of the room, and every book then shows that class only: the desk, plans, register, festing teams and insights. **All** shows every class again, except in Insights, which never adds classes up for a teacher. The academic office has the same choice as a list. The choice lasts until the browser tab is closed.
- **Who takes part** (`/committees`): event by event, the students who signed up or plan to go, then the festing teams and the committee lists. All of it follows the chosen class.
- **The event book** (`/absence`): opens from any event a student can go to. Page 1 is a calendar: the student picks an event, or adds one that is not there with its day, times and a picture that proves the enrollment. The proof is compulsory. Page 2 is for the classes missed. Page 3 checks everything and sends it to the teachers. For an event a forum posted here, sending also takes the student's seat. Teachers see the times and the proof with the request.
- **Plans** (`/plans`): a student sees their own plans here, and plans a new absence in the event book at `/absence`. Staff see every plan **by faculty**, **by student** and **by forum**. Faculty see the plans for their own subjects and for the class they are class teacher of. A forum sees who misses classes for its events and whether their teachers have agreed, but no subjects and no teachers.

## Forms

- **Forms** (`/forms`) is for forums and the academic office. Start from Registration, Feedback, Volunteers or an empty form. The form is in the middle, and the settings of the chosen field at the side.
- **Share** gives a link, a WhatsApp button and a QR code. The link opens that one form: no login, no menu and no way into the portal. The address cannot be guessed.
- **Answers** shows how many opened and answered it, a chart for each question, and every answer, with an Excel download. Only the forum that made the form and the academic office see them.
- A form can close on a day, after a number of answers, or by hand. It can show the date and place of one of the forum's events. These registrations stay with the form and are not added to the event's own sign-ups.

## The project plan

`/plan` is a small book of four pages about the project itself: its stages, then the plan for faculty, for students and for forums, step by step. Anyone with the link can read it without signing in, so keep names and passwords out of it. `/plan#faculty`, `/plan#student` and `/plan#forum` open it at that page. The stages and the steps are at the top of `frontend/src/pages/Project.tsx`: when a stage is finished, change its word to `done` there, and the ring, the cover and the count follow.

## Calendar and committee lists

- **BBA event calendar** (`/calendar`): the first book and the line at the top of everyone's room. It shows the college events together with those the forums post, as a month or as a list. Admin uploads the calendar workbook, then adds, edits or deletes events. Teachers add events too, and change only their own. Forums post theirs under **Our events**. Students only look. A later upload leaves events edited in the portal alone. Staff notes (the Remarks column) are hidden from students.
- The page opens with what is on today, was on yesterday, and is on this week. Once a day the bell lists what starts today and tomorrow.
- **Google Calendar**: one event from its details, or all of them through a personal link that Google re-reads by itself. Students get events for their own semester. The link stops working when the account is switched off.
- **Committee lists** (`/committees`): admin uploads the lists of the college (Committee, Team, Role, Name, USN, Section). A new upload replaces the committees named in the file. Each student is matched by USN.
- A class list that was uploaded before classes had logins is still on that page. **Make a class of them** gives every student in it a login.
- `JUUG26BBA12345` and `26BBA12345` count as the same USN. A matching name alone is never enough: admin confirms it with **Same person**.
- Students see their own committees and roles on their profile.

Never commit these lists: they hold student details.

## Rules built in

- Each subject a student misses is its own request, to its own teacher. All the subjects of one event are shown together as one plan.
- Teachers should approve **7 days** before the event. Students submit **2 days** before it. With less than a week's notice, the student gets 2 days from the approval. The two numbers are `ASK_DAYS` and `SUBMIT_DAYS` in `backend/app/reference.py`, and in `frontend/src/lib/utils.ts`.
- An event picked from the college calendar counts as approved by the college, so the teacher only gives activities. An event a student adds is marked "Added by the student", for the teacher to check.
- When several students ask for the same event and subject, the teacher sees one card, writes one plan and sends it to everyone who is ticked. Class times are copied only to the same section.
- On a request for a fest the teacher sees whether the student is on a festing team, by register number. A name without a number is marked "please check".
- Work can be submitted only when every activity is done and the hours reach what the course requires.
- Reminders appear in the bell when the person opens the site: work due soon, work not submitted, and requests waiting for approval. They are not emailed.
- Register checks are recorded for Fridays that have already come round. A week nobody recorded counts as zero.
- A letter can be issued only after the month's last Friday, for a student with every tick that month and a completed activity.
- Letters made in demo mode are marked as samples, on the letter and on the verify page.

## Put it on the internet

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

This builds the site and installs it on the Hostinger server as https://campus360.juooa.cloud. It asks for the server password once. Run it again to update the site. On the server everything is named `campus360`: the folder `/var/www/campus360`, the service and the nginx site. Messages: `journalctl -u campus360`.

Once it is installed, the server can also update itself from GitHub, with no other computer needed. In a git copy of this project on the server, run `bash deploy/update.sh`. It pulls, builds, and restarts the site.

The real data is in the database `cms_jain` on MongoDB Atlas. The site on this computer and the online one share it. Back it up from Atlas.

## The videos

The walkthrough, its small version and the transcript are in `frontend/public/media`. It was recorded before classes, forums and the short student profile were added. To change it, edit the words in `video/script.json`, build the website, and run:

```bash
cd video
npm install
npm run make
```

It records made-up people kept in memory, never your own data. It needs ffmpeg, Chrome, the backend environment, and the Lemo-Opuscar library with its voice (the top of `video/make.mjs` says how to point to them).

Three older guides (overview, student, faculty) are not on the site. `npm run guides` makes them from the words in `guides.json` and puts them in `video/guides`, which git leaves out. Their voice comes from `speak.py`, which sends those words to Microsoft's online voice service.

Every video on the site is silent, with its subtitles in the picture, so a downloaded copy has them too. Two short films are drawn entirely by code:

- **Away Game** (`video/away-game`, 1:01): a pop-up book. Uses the [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) library in `~/lemo-opuscar`. Change the words and the timing in `story.js`, then run `sh video/away-game/make.sh` in Git Bash and copy `out/away-game.mp4` to `frontend/public/media`.
- **Raise the bar** (`video/film`, 0:29): `node film/make.mjs` draws it. The subtitles are the list `CAPTIONS` in `film.js`. The other files there (`voice.py`, `score.mjs`, `voices`, `keep-the-marks-music.mp4`) belong to the earlier version with sound, and the site does not use them.

Run `npm run build` in `frontend` after changing anything in `public/media`.

## Work on the code

```powershell
cd backend; .\.venv\Scripts\python -m uvicorn app.main:app --reload
cd frontend; npm run dev        # http://localhost:5173, in a second window
cd backend; .\.venv\Scripts\python -m pytest
```

Set `TEST_MONGO_URL` to run the tests on a real MongoDB instead of the in-memory one. They empty the database `eaa_aol_test` each time; `TEST_MONGO_DB` names another. Never point them at the online database.

| Where | What |
|---|---|
| `backend/app/routes_requests.py` | The request workflow, steps 1 to 9 |
| `backend/app/routes_register.py` | Friday checks, scores, letters, verification, export |
| `backend/app/routes_misc.py` | Insights, notifications, people and courses |
| `backend/app/routes_calendar.py` | Calendar, committees and the earlier class lists |
| `backend/app/routes_classes.py`, `classlist.py`, `sheets.py` | Classes, understanding a class list, reading and writing Excel files |
| `backend/app/accounts.py` | Usernames, first passwords and the Excel to hand them out |
| `backend/app/department.py`, `routes_department.py`, `routes_proofs.py` | Faculty mapping, timetable, and verifying outside events |
| `backend/app/routes_forums.py`, `routes_events.py`, `directory.py` | Forums and their teams, events, sign-up, door, passport |
| `backend/app/routes_teams.py`, `mailer.py`, `mail_script.py`, `mail_settings.py` | Festing teams, and email |
| `backend/app/notices.py`, `routes_notices.py` | Event emails to students |
| `backend/app/routes_forms.py` | Forms with a link, and their answers |
| `backend/app/routes_plans.py` | Plans by faculty, by student and by forum |
| `backend/app/reference.py` | The 11 steps, tracks, outcomes and pillars. Edit wording here |
| `backend/app/seed.py`, `seed_campus.py` | Sample data |
| `frontend/src/pages` | One file per screen |
| `frontend/src/components` | Shared pieces: calendar, letter, dialogs |
| `frontend/src/styles.css` | Colours, type and shared styles. Change the look here |
| `art/make.py` | Makes the four home page pictures with ComfyUI |

## The look

The design follows the original `eaa-aol-build-02.html`: same colours, type and layout. The motion is in `frontend/src/components/Motion.tsx`, inspired by designs on [MotionSites](https://motionsites.ai). It switches off for people who ask their device for less motion.

When the site opens on the home page, the logo draws itself in the centre and flies to the top left, like the Office of Academics micro site. A click or key skips it. It is in `frontend/src/components/Opening.tsx`.

## The study room

Everyone lands here after signing in (`/room`). There is one book for each part of the portal, and each kind of user has their own. The profile is at the top right.

In **My Library** every subject is a book. Click one and it opens on the screen: first the contents, then a page for each event with the days missed, the teacher's activities and the submit button. Turn the pages with the buttons, the arrow keys or a swipe.

| File | What it does |
|---|---|
| `frontend/src/lib/books.tsx` | Which books appear, their covers and wording |
| `frontend/src/lib/shelf.ts` | Places the books in rows and opens them |
| `frontend/src/pages/Room.tsx`, `room.css` | The page and its look |
| `frontend/src/pages/Absence.tsx`, `Plans.tsx`, `Library.tsx` | Plan my absence, My Plans, My Library |
| `frontend/src/components/OpenBook.tsx`, `book.css` | The book that opens: cover, pages, keys and swipes |

The four small pictures on the home page cards were made on this computer with [ComfyUI](https://github.com/comfyanonymous/ComfyUI), installed in `~/ComfyUI`. To make them again, run `~/ComfyUI/.venv/Scripts/python art/make.py`, then `npm run build` in `frontend`. To use your own, replace the files in `frontend/public/art`.

## Open-source parts

[Radix UI](https://github.com/radix-ui/primitives), [Recharts](https://github.com/recharts/recharts),
[Sonner](https://github.com/emilkowalski/sonner), [TanStack Query](https://github.com/TanStack/query) and [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) are MIT licensed.
[Lucide](https://github.com/lucide-icons/lucide) and [canvas-confetti](https://github.com/catdad/canvas-confetti) are ISC licensed.
