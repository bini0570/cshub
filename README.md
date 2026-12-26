# FundFlow

Minimal, responsive Monte Carlo donation simulation calculator built with React and TypeScript.

## Features

- **Zero-state setup** — starts empty with Target, Audience, Min, Max, and Conversion inputs
- **Auto-generated tiers** — starts at min, steps to 100, then increments by +100 (`50, 100, 200, 300…`)
- **Live Risk Slider** — shift smoothly between many small gifts (low risk) and fewer large gifts (high risk)
- **Monte Carlo simulation** — compound Binomial-Multinomial sampling (10,000 runs)
- **Interactive charts & export** — Outcomes histogram, tier tabs (`Prob %`, `Donors`, `Revenue`), CSV, PDF, and copy summary
- **Mobile & desktop responsive** — Dark/Light theme and English/Amharic (`EN` / `አማ`) toggle

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

*Simulation and planning tool only — not a payment platform.*
