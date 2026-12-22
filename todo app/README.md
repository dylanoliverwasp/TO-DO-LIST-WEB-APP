# To-do lists
Multiple to-do lists per user, with sign-up, log in and log out.

**Stack:** Node.js, Express, PostgreSQL, plain HTML/CSS/JS. **Hosting:** Render (app) and Neon (database).

## Run locally
Needs Node 20.6+ and a PostgreSQL database.

    npm install
    cp .env.example .env      # put your DATABASE_URL in it
    node --env-file=.env server.js

Open http://localhost:3000.

## Deploy
1. Create a Postgres database on Neon and copy its connection string.
2. Push this folder to GitHub.
3. On Render, create a Web Service from the repo. Build: `npm install`. Start: `npm start`.
4. Set `DATABASE_URL` and `NODE_ENV=production`.

## Test account
    TEST_PASSWORD='choose-one' node --env-file=.env seed.js

The email is judge@example.com.

## Known issues
- No password reset.
- The login rate limit is held in memory and resets on restart.
- Renaming and editing use browser prompt boxes.
