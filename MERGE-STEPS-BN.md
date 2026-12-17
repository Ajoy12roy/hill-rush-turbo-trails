# Hill Rush Live Demo — Merge Steps (বাংলা)

এই patch-এ ৪টা file আছে। এগুলা তোমার project folder-এ বসালেই
GitHub-এ push করার পর game-টা live হয়ে যাবে:
**https://ajoy12roy.github.io/hill-rush-turbo-trails/**

## আগে repo-র নাম বদলাও (একবারই)

Terminal দিয়ে (GitHub CLI `gh` থাকলে):
```powershell
gh auth login
gh repo rename hill-rush-turbo-trails --repo Ajoy12roy/hill-rush-turbo-trails-v2
```

অথবা website দিয়ে: repo → **Settings** → Repository name-এ
`hill-rush-turbo-trails` লিখে **Rename**।

নাম বদলানোর পর তোমার PC-র folder-এ remote ঠিক করো:
```powershell
git remote set-url origin https://github.com/Ajoy12roy/hill-rush-turbo-trails.git
```

## তারপর patch merge করো

1. এই ZIP-টা extract করো।
2. ভিতরের সব file/folder (`index.html`, `vite.config.ts`, `README.md`,
   `.github` folder) তোমার project folder-এ copy করো — replace চাইলে **Replace** দাও।
   (`.github` folder-টা নতুন, ওটাই auto-deploy করবে।)
3. Terminal-এ:
```powershell
git add .
git commit -m "Add GitHub Pages live demo deploy"
git push
```
4. GitHub-এ repo → **Settings → Pages** → Source: **GitHub Actions** সিলেক্ট করো।
5. **Actions** tab-এ deploy শেষ হওয়া পর্যন্ত অপেক্ষা করো (১–২ মিনিট)।
6. Live link: https://ajoy12roy.github.io/hill-rush-turbo-trails/
7. Repo-র About ⚙️-তে Website ঘরে এই link-টা বসিয়ে দাও।

এরপর থেকে যতবার `git push` করবা, live game নিজে নিজে update হয়ে যাবে।

## Profile-এর নাম বদলানো

Website দিয়ে: profile → **Edit profile** → Name-এ `Ajoy Roy` লিখে Save।

Terminal দিয়ে (gh CLI থাকলে):
```powershell
gh api user -f name="Ajoy Roy" -f bio="Full-Stack Developer · TypeScript, Next.js, React · ML & Game Dev Enthusiast · NASA Space Apps 2026" -f location="Mymensingh, Bangladesh"
```

## Profile README বদলানো

`Ajoy12roy-profile-README.md` file-টার পুরো লেখা copy করে তোমার
`Ajoy12roy` repo-র `README.md`-তে paste করে দাও (আগেরটা মুছে),
তারপর:
```powershell
git add README.md
git commit -m "Refresh profile README with game development section"
git push
```
