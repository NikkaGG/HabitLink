import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'tests',testMatch:'*.spec.ts',workers:1,timeout:80000,expect:{timeout:25000},use:{actionTimeout:12500,baseURL:'http://127.0.0.1:3204',timezoneId:'UTC',viewport:{width:390,height:844},reducedMotion:'reduce',screenshot:'only-on-failure'},webServer:{command:'npm run dev -- -p 3204',env:{E2E:'1',BOT_TOKEN:'',APP_URL:'',DATABASE_URL:''},url:'http://127.0.0.1:3204',timeout:90000}})

