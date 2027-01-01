# Musicframe - Music Review Website

A collaborative music review website with Google authentication and cloud-based participant tracking.

## Features

- **Google Sign-In**: Secure authentication with Google Identity Services
- **Join Monthly Discussions**: Click to participate in each month's music review
- **Firebase Cloud Storage**: Participants and albums synced across all users in real-time
- **Private Album Attribution**: Participant identities and album ownership stay hidden until voting is complete; you can still edit, lock, or delete your own unlocked album
- **YouTube Music Integration**: Automatically search and add albums with cover art
- **User Restrictions**: Only approved users can sign in (configurable)
- **Monthly Navigation**: Browse through different months with arrow buttons
- **Season Statistics and Awards**: A moderator selects the shared month range for statistics, awards, and voting games
- **Avatar Display**: See profile pictures of all participants
- **Album Grid**: Display album covers with titles and artists, clickable to YouTube Music
- **One Album Per User**: Each participant can add one album per month
- **Responsive Design**: Works on desktop, tablet, and mobile
- **Session Persistence**: Stays logged in across page refreshes

## Setup Instructions

### 1. Get Google OAuth Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Go to **APIs & Services** → **Credentials**
4. Click **Create Credentials** → **OAuth 2.0 Client ID**
5. Configure the OAuth consent screen:
   - Choose **External** user type
   - Set to **Testing** mode (not Production)
   - Add test users (emails of people who can access the app)
6. For Application type, select **Web application**
7. Add authorized JavaScript origins:
   - `http://localhost:8000` (for local testing)
   - `http://127.0.0.1:8000`
   - Your GitHub Pages URL: `https://yourusername.github.io`
8. Copy your **Client ID**

### 2. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Click **Add project** and name it (e.g., "musicframe")
3. Disable Google Analytics (optional)
4. Click **Create project**
5. Click the **Web icon** `</>` to add a web app
6. Register app with nickname (e.g., "Musicframe Web")
7. Copy the Firebase config object
8. Go to **Firestore Database** → **Create database**
9. Choose **Start in test mode**
10. Select a region and click **Enable**

### 3. Get YouTube Data API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Use the same project from Step 1
3. Go to **APIs & Services** → **Library**
4. Search for "YouTube Data API v3"
5. Click on it and click **Enable**
6. Go to **APIs & Services** → **Credentials**
7. Click **Create Credentials** → **API Key**
8. Copy your API key
9. (Recommended) Click **Restrict Key** and add:
   - Application restrictions: HTTP referrers
   - Add your website URLs (localhost and GitHub Pages)
   - API restrictions: YouTube Data API v3

### 4. Configure the Website

1. Open `index.html` and replace the placeholder with your actual Google Client ID (line 17):
```html
data-client_id="YOUR_ACTUAL_CLIENT_ID.apps.googleusercontent.com"
```

2. Open `script.js` and update the YouTube API key (line 12):
```javascript
const YOUTUBE_API_KEY = 'YOUR_ACTUAL_YOUTUBE_API_KEY';
```

3. Update the `ALLOWED_USERS` array (lines 22-26) with authorized emails:
```javascript
const ALLOWED_USERS = [
    'your.email@gmail.com',
    'friend@gmail.com'
];
```

### 4. Set Firebase Security Rules

The deployed rules are maintained in [firestore.rules](firestore.rules).
After signing in with `firebase login`, deploy them manually with:

```bash
firebase deploy --only firestore:rules
```

The GitHub Actions workflow deploys rules when their configuration changes on
`main`, or when manually started from the Actions tab. Its Workload Identity
Federation provider is restricted to this repository, branch, and workflow, and
its service account can validate and publish rules. Their identifiers are stored
in the GitHub repository variables `GCP_WORKLOAD_IDENTITY_PROVIDER` and
`FIREBASE_DEPLOY_SERVICE_ACCOUNT`. Changes made directly in Firebase are not
automatically imported into the repository.

The current rules permit public reads and several public writes. They are not
a complete production security policy. In Firestore, create the
`config/moderators` document with an `emails` array containing the verified
Google sign-in addresses of moderators; the client-side fallback moderator list
does not grant Firestore permissions.

### 5. Run Locally

Since this uses Google Sign-In, you need to serve it over HTTP (not file://):

```bash
# Using Python 3
python -m http.server 8000

# OR using Node.js
npx http-server -p 8000
```

Then open: http://localhost:8000

## How It Works

### Season statistics and awards

A moderator starts the shared season and chooses inclusive start and end months.
Open **Season statistics and awards** to view the current shared season;
only a moderator can change its period. The selected period and **Close**
button remain visible at the top while scrolling. Use **📊 Stats**, **🏆 Awards**
and **🎮 Games** to switch between the season's three sections.
The highlights can be explored by swiping or scrolling horizontally,
using the navigation buttons, or focusing the highlights and using arrow keys.
The Next button on the last slide continues to the next section.
After the season facts, the Frameys open with slides for the most mediocre,
lowest-rated and highest-rated albums.
The monthly placement leader award reveals who added the most first-place
albums, followed by the leaders for first, second and third places. Monthly
rankings use distinct average scores, share places for tied scores, and exclude
unfinished current or future months. After the reveal, each eligible member's
first-, second- and third-place album counts are shown.
Each award presents its contenders alphabetically without scores. Select
**Reveal winner** for an in-place animation, followed by the full results.
The contenders are concealed and shuffled before the animation highlights one winner,
then the results reveal any ties. Rankings use the
top three distinct means, or distances from 5 for the most mediocre award, and
include all tied albums, so there may be more than three contenders.
The results show each participant's avatar and visible album rating alongside
the average; participant names are available on hover. Reduced motion skips
the animation and shows the results immediately.
When tracks tie as most influential, all tied tracks are shown in the highlight.
The album-count and listening-time highlights show a collage of season covers;
unavailable cover URLs fall back to the first track's YouTube image when
available, and albums without available artwork use a placeholder. Framey
contenders and results display larger square covers like the album grid.
The genre word cloud uses the supplied album genres included with the app.
Larger words represent genres appearing on more season albums; an album can
count for multiple genres. Albums without a matching supplied entry are
excluded. Genres are not looked up online.
Hover, focus or tap a genre to see its albums and covers; use arrow keys to
scroll a long tooltip and Escape to close it.
Choose a period on the season selection screen; the default is November 2025
through December 2026. December is labeled
as a classic month but uses the same rules as other months. Album statistics
use the mean of available 0–10 album ratings. The most mediocre album is the
one closest to 5. Most influential tracks counts each person once per track if they gave a
favorite, least-favorite, liked or disliked reaction, or a visible numeric
rating. Ties are displayed. Reactions are always visible; numeric ratings
from current or future months are included only when visible to everyone.
Past-month numeric ratings are included. Each influential track shows participant
avatars with their visible ratings and a breakdown by type; a person can have
both a reaction and a numeric score.

Listening time is an estimate based on one play of each album, not actual play
tracking. Some supplied album durations are approximate, so the combined
total is not a guaranteed minimum.
The shortest and longest albums are selected from albums with known durations;
ties are shown, and available album covers appear alongside results.
Albums are matched by artist and title (including known uploader aliases), or
by title alone when the artist is unavailable. These figures are included with
the app, not written to Firestore. Previously saved manual totals remain in
Firestore and are used for albums without a supplied figure.

For albums without supplied or manually saved durations, the app automatically
sums YouTube video durations from the full playlist. If an album has no
playlist link, it uses its stored track video IDs instead. A duration is
included only when all videos in that list are available. Select **Show season**
to retry the lookup; the page reports coverage. YouTube
durations and tracklists may not exactly match the album; incomplete or
unavailable tracklists are excluded. YouTube API quota and restrictions apply;
automatic lookups use quota each time a season is opened.

The album game includes the highest average-rated album from each month,
including ties. The other games include tracks marked favorite and least
favorite, respectively. A moderator draws each bracket, freezing its candidates and the
currently recorded, non-left participants in the selected months. Candidates
are randomly drawn into a single-elimination bracket. Whenever a round has an
odd number of entries, an eligible participant chooses one to eliminate before
the remaining entries are paired. For example, 11 entries become 10, whose
five winners become four after another exclusion. There are no byes.
Each voter can choose an entry in every matchup of the current round, in any
order. Your choice is marked, and you can reset and change it until a moderator
advances the round. All voters must vote on each matchup before the moderator
can advance; tied matches are cleared for everyone to vote again while other
matches keep their votes. Earlier bracket formats still advance automatically;
moderators can reset them to use the current format. The final
winner receives the Framey. Brackets and votes are shared through Firestore and
are keyed by month range and category. Everyone should refresh after an update:
an older open client can still advance a round automatically. Games appear one at a time: least-favorite
song, favorite song, then album of the season. Each bracket unlocks when all
previous brackets have a winner; resetting an earlier one locks later games
until it is finished again. They do not automatically change when
later ratings or participants change. Existing games remain available
separately in their original format. A moderator can reset an individual
bracket after confirmation; this clears its votes and progress while preserving
the first-round draw, first-round exclusion and voter list; later exclusions
are cleared. To convert a bracket created with older rules, select an entry
to eliminate if necessary and confirm its reset. The conversion clears votes,
preserves the candidate and voter lists, and creates a new draw. Excluded
entries and their rounds remain visible in the game.
The mirrored bracket connects matchups only after their destinations are known.
Track games offer play buttons in matchups, brackets and elimination choices.
YouTube tracks play in a centered floating player without blocking the page;
use its YouTube controls to pause and seek. Other linked tracks open in a new tab.
Tracks without a playable link are marked unavailable.

Moderators can choose **Start Frameys for everyone**, select a period, and
open it for all signed-in participants. The latest shared period is also opened
when someone signs in later; anyone can reopen it after closing it. Changing the
period opens the new shared season for everyone. This uses `config/frameySession`
and requires [firestore.rules](firestore.rules) and an existing
`config/moderators` document with an `emails` array.

The current Firestore rules allow anyone to update existing games: client-side
voter and moderator checks are not a security boundary. Restrict game updates
and other public writes before production use.

### Adding Albums

1. Click the "**+ Add Your Album**" button
2. Enter the **album title** and **artist name**
3. The app automatically searches YouTube Music using the YouTube Data API
4. It finds the most relevant result and shows you the title for confirmation
5. If correct, click OK to add it with:
   - Album cover art (automatically fetched)
   - Clickable link to YouTube Music
6. Your album appears in the grid with a **green border** to highlight it
7. Each user can only add **one album per month**

### Participants

- Click "**Join Discussion**" to add yourself to the current month
- Your profile picture appears as a circular avatar
- Hover over avatars to see names
- Your own avatar has a **green glow**

### 6. Deploy to GitHub Pages

1. Create a GitHub repository
2. Push your code:
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/yourusername/musicreview.git
git push -u origin main
```
3. Go to repository **Settings** → **Pages**
4. Under **Source**, select **main** branch
5. Click **Save**
6. Your site will be live at: `https://yourusername.github.io/musicreview`
7. **Important**: Add this URL to your Google OAuth authorized origins!

## File Structure

- `index.html` - Main HTML structure with Firebase SDK
- `styles.css` - All styling and responsive design
- `script.js` - Authentication, Firebase integration, and app logic
- `README.md` - This file

## How to Use

1. Sign in with your Google account
2. Click **"+ Join This Month's Discussion"** to participate
3. Your avatar and name will appear in the participants list
4. All users see the same participants in real-time
5. Navigate months with arrow buttons
6. Sign out when done

## Customization

### Add Albums for a Month

Edit the `monthData` object in `script.js`:

```javascript
const monthData = {
    '2025-12': {
        participants: [],  // Loaded from Firebase
        albums: [
            { 
                title: 'Album Name', 
                artist: 'Artist Name', 
                gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' 
            }
        ]
    }
};
```

### Add New Months

Just add a new key to `monthData` with the format `YYYY-MM`:

```javascript
'2026-02': {
    participants: [],
    albums: [...]
}
```

## Security Notes

✅ **Safe to commit to GitHub:**
- Google Client ID (public by design)
- Firebase config (public API keys)
- All HTML/CSS/JS code

❌ **Never commit:**
- Client Secret (you don't have one for client-side auth)
- Firebase Admin SDK credentials

**Security is enforced by:**
- Google OAuth test user restrictions
- Client-side email allowlist
- Firebase security rules
- Domain restrictions in Google Cloud Console

## Troubleshooting

**Error 401: invalid_client**
- Make sure you replaced `YOUR_GOOGLE_CLIENT_ID` in `index.html` with your actual Client ID

**Error 400: origin_mismatch**
- Add the exact URL you're using to Google Cloud Console authorized origins
- Wait 1-2 minutes for changes to propagate

**"Access denied" message**
- Add your email to the `ALLOWED_USERS` array in `script.js`
- Or add yourself as a test user in Google OAuth consent screen

**Participants not showing**
- Check browser console for Firebase errors
- Verify Firebase security rules are published
- Make sure Firestore database is created and enabled

## Encrypted album backups

The GitHub Actions workflow backs up the Firestore `albums` collection daily at
02:17 UTC and can also be started manually. It runs on your own Windows machine,
encrypts each snapshot with [age](https://github.com/FiloSottile/age), and commits
only the encrypted file to `backups/albums/`. The computer and runner must be
online. Scheduled Actions can be delayed; check the Actions tab for failures.
These backups start when configured and cannot recover earlier deletions. They
do not include participants, other collections, or Firestore subcollections.
Firestore reads count against the project's quota.

### Setup

1. Install Node.js 18 or later, Git, and the age Windows tools on the runner.
   Make sure `node`, `git`, `age`, and `age-keygen` are on the runner's PATH.
2. On that computer, create a key in a restricted folder **outside this repository**:
   ```powershell
   $keyDir = "$env:USERPROFILE\musicframe-keys"
   New-Item -ItemType Directory -Force -Path $keyDir
   icacls $keyDir /inheritance:r /grant:r "$($env:USERDOMAIN)\$($env:USERNAME):(OI)(CI)F"
   if ($LASTEXITCODE -ne 0) { throw "Could not restrict key directory permissions." }
   age-keygen -o "$keyDir\album-backup-key.txt"
   age-keygen -y "$keyDir\album-backup-key.txt"
   ```
   Check the folder's Windows security settings and restrict access to your
   account. The age key generator may still warn about Windows file permissions.
   Save a separate secure copy of the key file. Anyone with the key can read
   every backup; losing it makes the backups unrecoverable. Never commit it.
3. In the repository's **Settings → Secrets and variables → Actions →
   Variables**, create `AGE_RECIPIENT` using the public key printed by the
   second command, not the private key file.
4. Under **Settings → Actions → Runners**, add a self-hosted Windows x64 runner
   with the label `musicframe-backup`. Follow GitHub's setup instructions and
   keep the runner running. Restart it after changing its PATH. Under **Actions
   → General → Workflow permissions**, allow read and write permissions.
5. Commit and push this workflow to `main`, then run **Encrypted album backup**
   from the Actions tab to verify it. A failed encryption, read, commit, or push
   fails the job rather than publishing an incomplete snapshot.

**Runner security:** This is a public repository. Anyone able to change a
workflow that targets your self-hosted runner could execute code on its machine.
Use a dedicated, minimally privileged machine or account, restrict repository
write access, and do not run untrusted pull-request code on the runner.
Backups do not change the existing Firestore security rules.

### Restore a deleted album

Install age and Node.js on the restoring machine. First preview a backup locally:

```powershell
node .github\scripts\restore-album.js backups\albums\YOUR_BACKUP.json.age --identity "$env:USERPROFILE\musicframe-keys\album-backup-key.txt"
```

Copy the ID of the album to restore, then run:

```powershell
node .github\scripts\restore-album.js backups\albums\YOUR_BACKUP.json.age --identity "$env:USERPROFILE\musicframe-keys\album-backup-key.txt" --id ALBUM_ID --apply
```

The restore preserves the album's original ID and stored Firestore field types,
including ratings and comments. It refuses to overwrite an existing document.
Firestore-managed creation and update timestamps are recreated, not restored.
The current Firestore rules must allow creation; permission errors are reported.
