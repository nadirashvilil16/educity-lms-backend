# EduCity LMS — Backend

Express + MongoDB API for the EduCity LMS (student / teacher / parent / admin panels).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the data model and API map.

## Setup

```
npm install
copy .env.example .env   # then fill in MONGO_URI and JWT_SECRET
npm run dev
```

## Branching

Follow the team workflow guide: work happens on `backend/<task-name>` branches cut from `develop`,
PR'd back into `develop`. `main` only receives merges from `develop` for stable/demo versions.

```
git checkout develop
git pull origin develop
git checkout -b backend/task-name
```
