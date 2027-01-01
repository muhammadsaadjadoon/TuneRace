# Security

TuneRace is built to run on your own computer.

- Passwords are stored as salted scrypt hashes. Login cookies are HttpOnly, and only their hash is stored.
- Every race, file and download is checked against the signed-in user.
- Requests that change something need a header that other websites cannot send.
- API keys are stored as hashes and shown once. API requests read no cookies.
- Text cells in the download of scored rows are protected against spreadsheet formulas.
- After eight wrong passwords for one email, sign-in pauses for five minutes.
- Uploaded files stay in `backend/storage` and are deleted with their race.

Before you put it on the internet: serve it over HTTPS, set `TUNERACE_SECURE_COOKIE=1`, add rate limits for guest accounts and uploads at your proxy, and back up the storage folder. There is no email check and no password reset.

To report a problem, write to the author through his [portfolio](https://muhammadsaadjadoon.netlify.app).
