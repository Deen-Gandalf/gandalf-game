# Gandalf card game

An online multiplayer version of Gandalf for 2–6 players. Anyone with the link can play. No accounts needed.

## Put it online with Render (free)

### 1. Put the files on GitHub
1. Make a free account at github.com.
2. Click **+** (top right), then **New repository**. Name it `gandalf`, leave it Public, and click **Create repository**.
3. On the next page, click **uploading an existing file**.
4. Drag in all four files: `server.js`, `index.html`, `package.json` and `README.md`.
5. Click **Commit changes**.

### 2. Run it on Render
1. Make a free account at render.com. The easiest way is to sign up with your GitHub account.
2. Click **New**, then **Web Service**, and pick your `gandalf` repository.
3. Use these settings:
   - **Language / Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance type:** Free
4. Click **Create Web Service** (the button may say **Deploy**). Wait a minute or two until it says **Live**.
5. Your game's link is shown at the top of the page and ends in `.onrender.com`.

### 3. Play
- Open the link, type your name and click **Open a new table**.
- Click **Copy invite link** and send it to your friends. They type their name and join.
- Once 2–6 people are seated, anyone at the table can click **Deal the cards**.

## Good to know
- On the free plan the server goes to sleep after about 15 minutes with nobody playing. The first person to open the link afterwards waits a little while it wakes up.
- Tables only exist while the server is awake. When it goes to sleep or restarts, any open tables disappear, so just open a new one.
- If someone drops out mid-game, the others get a button to skip that person's turn.
- To change something, edit the file on GitHub and commit. Render redeploys it automatically.

## Run it on your own computer (optional)
Install Node.js 18 or newer, then run `node server.js` in this folder and open http://localhost:3000. To play on your own computer, open it in a few browser tabs.
