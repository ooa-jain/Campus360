# Campus360: EAA & AoL portal

Enablement of Academic Advancement and Assurance of Learning, for the Center for Management Studies (BBA).
React website, FastAPI backend, MongoDB database. It grew out of Build 02 and covers all 11 steps.

## Start it

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1
```

Open http://localhost:8000. The first run installs what it needs. API documentation is at http://localhost:8000/docs.

You need Python 3.12 or newer, Node 20 or newer, and MongoDB running (`winget install MongoDB.Server`, or put a MongoDB Atlas connection string in `backend/.env` as `MONGO_URL`).

The site starts empty, with no sample data. To practise with made-up people, run `start.ps1 -Demo`. It uses its own database, `eaa_aol`, and never touches real data. Without MongoDB on the computer, it keeps the practice data in memory until you stop it.

### Demo login

In demo mode the sign-in page has one-click **Student demo**, **Faculty demo** and **Admin demo** buttons. The same accounts also work with a password, `sample-pass-2026`:

| Role | Email |
|---|---|
| Student | `student.a@example.com` |
| Faculty | `faculty.a@example.com` |
| Admin | `admin@example.com` |

The real site has **Login as Student** and **Login as Faculty** too, with no password. They open a practice copy with made-up people, kept in memory and put back every day (`backend/app/practice.py`). They can never read or change real records.

Admin always signs in with a password. To create that login, or change its password, run this on the server in the git copy of the project:

```bash
bash deploy/admin.sh
```

## First sign-in

Create the first admin. It asks for the name and email, prints a temporary password once, and asks for a new one at first sign-in:

```powershell
cd backend; .\.venv\Scripts\python -m app.create_admin
```

Then sign in, open **Admin**, and add faculty first, then courses, then the class list.

## Who can do what

| Role | Screens | Can do |
|---|---|---|
| Student | Student Events, My Plans, My Library, profile | Plan an absence, finish the activities, submit, write what they learned, see letters |
| Faculty | Faculty desk, AoL register, Insights | Approve with activities, decline, mark work complete or send it back (only for their own courses), tick the register, issue letters |
| Admin | All of the above for every course, plus Admin | Add people one by one or from a class list, switch accounts off, reset passwords, manage courses |
| Anyone | Home, Verify a letter | Check that a letter code is genuine |

## Calendar, class lists and committees

- **Calendar** (`/calendar`): everyone signed in sees every event. Admin uploads the calendar workbook, then adds, edits or deletes events. A later upload leaves events edited in the portal alone. Staff notes (the Remarks column) are hidden from students.
- The page opens with what is on today, was on yesterday, and is on this week. Once a day the bell lists what starts today and tomorrow.
- **Google Calendar**: one event from its details, or all of them through a personal link that Google re-reads by itself. Students get events for their own semester. The link stops working when the account is switched off.
- **Classes** (`/committees`): faculty upload a class list (USN, Name, and optionally Section and Semester). Each student is matched by USN to their committees, teams and roles. This does not create sign-ins; admin does that in **Admin**.
- Admin uploads the committee lists (Committee, Team, Role, Name, USN, Section). A new upload replaces the committees named in the file.
- `JUUG26BBA12345` and `26BBA12345` count as the same USN. A matching name alone is never enough: admin confirms it with **Same person**.
- Students see their own committees and roles on their profile.

Never commit these lists: they hold student details.

## Rules built in

- Each subject a student misses is its own request, to its own teacher. All the subjects of one event are shown together as one plan.
- Teachers should approve **7 days** before the event. Students submit **2 days** before it. With less than a week's notice, the student gets 2 days from the approval. The two numbers are `ASK_DAYS` and `SUBMIT_DAYS` in `backend/app/reference.py`, and in `frontend/src/lib/utils.ts`.
- An event picked from the college calendar counts as approved by the college, so the teacher only gives activities. An event a student adds is marked "Added by the student", for the teacher to check.
- Work can be submitted only when every activity is done and the hours reach what the course requires.
- Reminders appear in the bell when the person opens the site: work due soon, work not submitted, and requests waiting for approval. No email or phone message is sent.
- Register checks are recorded for Fridays that have already come round. A week nobody recorded counts as zero.
- A letter can be issued only after the month's last Friday, for a student with every tick that month and a completed activity.
- Letters made in demo mode are marked as samples, on the letter and on the verify page.

## Put it on the internet

```powershell
powershell -ExecutionPolicy Bypass -File deploy.ps1
```

This builds the site and installs it on the Hostinger server as https://campus360.juooa.cloud. It asks for the server password twice. Run it again to update the site. On the server everything is named `campus360`: the folder `/var/www/campus360`, the service and the nginx site. Messages: `journalctl -u campus360`.

Once it is installed, the server can also update itself from GitHub, with no other computer needed. In a git copy of this project on the server, run `bash deploy/update.sh`. It pulls, builds, and restarts the site.

The real data is in the database `cms_jain` on MongoDB Atlas. The site on this computer and the online one share it. Back it up from Atlas.

## The "How it works" video

The video, the small version and the transcript are in `frontend/public/media`. To change it, edit the words in `video/script.json`, build the website, and run:

```bash
cd video
npm install
npm run make
```

It records made-up people kept in memory, never your own data. It needs ffmpeg, Chrome, the backend environment, and the Lemo-Opuscar library with its voice (the top of `video/make.mjs` says how to point to them).

Two short films are drawn, scored and voiced entirely by code. Both voices are made on this computer; nothing is sent online.

- **Away Game** (`video/away-game`, 1:01): a narrated pop-up book. Uses the [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) library in `~/lemo-opuscar`. Change the words in `lines.json` and the timing in `story.js`, then run `sh video/away-game/make.sh` in Git Bash and copy `out/away-game.mp4` to `frontend/public/media`.
- **Keep the marks** (`video/film`, 0:29): `node film/make.mjs` draws it and `voice.py` adds the commentator from `lines.json`. `voice.py` reads the music-only copy, `keep-the-marks-music.mp4`, so save a new render under that name first.

Run `npm run build` in `frontend` after changing anything in `public/media`.

## Work on the code

```powershell
cd backend; .\.venv\Scripts\python -m uvicorn app.main:app --reload
cd frontend; npm run dev        # http://localhost:5173, in a second window
cd backend; .\.venv\Scripts\python -m pytest
```

Set `TEST_MONGO_URL` to run the tests against a real MongoDB instead of the in-memory one.

| Where | What |
|---|---|
| `backend/app/routes_requests.py` | The request workflow, steps 1 to 9 |
| `backend/app/routes_register.py` | Friday checks, scores, letters, verification, export |
| `backend/app/routes_misc.py` | Insights, notifications, people and courses |
| `backend/app/routes_calendar.py`, `sheets.py` | Calendar, committees, class lists, and reading Excel or CSV files |
| `backend/app/reference.py` | The 11 steps, tracks, outcomes and pillars. Edit wording here |
| `backend/app/seed.py` | Sample data |
| `frontend/src/pages` | One file per screen |
| `frontend/src/components` | Shared pieces: calendar, letter, dialogs |
| `frontend/src/styles.css` | Colours, type and shared styles. Change the look here |
| `art/make.py` | Makes the four home page pictures with ComfyUI |

## The look

The design follows the original `eaa-aol-build-02.html`: same colours, type and layout. The motion is in `frontend/src/components/Motion.tsx`, inspired by designs on [MotionSites](https://motionsites.ai). It switches off for people who ask their device for less motion.

When the site opens on the home page, the logo draws itself in the centre and flies to the top left, like the Office of Academics micro site. A click or key skips it. It is in `frontend/src/components/Opening.tsx`.

## The study room

Everyone lands here after signing in (`/room`). Students have three books: **Student Events**, **My Plans** and **My Library**. Staff have one book for each tool. The profile is at the top right.

In **My Library** each approved subject is a book. Inside are the days missed, the teacher's activities, and the submit button.

| File | What it does |
|---|---|
| `frontend/src/lib/books.tsx` | Which books appear, their covers and wording |
| `frontend/src/lib/shelf.ts` | Places the books in rows and opens them |
| `frontend/src/pages/Room.tsx`, `room.css` | The page and its look |
| `frontend/src/pages/Plan.tsx`, `Plans.tsx`, `Library.tsx` | Plan my absence, My Plans, My Library |

The four small pictures on the home page cards were made on this computer with [ComfyUI](https://github.com/comfyanonymous/ComfyUI), installed in `~/ComfyUI`. To make them again, run `~/ComfyUI/.venv/Scripts/python art/make.py`, then `npm run build` in `frontend`. To use your own, replace the files in `frontend/public/art`.

## Open-source parts

[Radix UI](https://github.com/radix-ui/primitives), [Recharts](https://github.com/recharts/recharts),
[Sonner](https://github.com/emilkowalski/sonner), [TanStack Query](https://github.com/TanStack/query) and [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) are MIT licensed.
[Lucide](https://github.com/lucide-icons/lucide) and [canvas-confetti](https://github.com/catdad/canvas-confetti) are ISC licensed.
