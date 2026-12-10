# 📚 Bookshelf UZ — bot + admin panel + Mini App

## Ishga tushirish
1. Node.js 18+ o'rnating.
2. `cp .env.example .env` va ichini to'ldiring (BOT_TOKEN, ADMIN_PASSWORD, CARD, WEBAPP_URL).
3. `npm install`
4. `npm start`

## Kanallarda sozlash (MUHIM)
Botni **ikkala kanalga ham admin** qiling:
- @bookshelf_uz_market — "Post messages", "Pin messages" huquqlari bilan (e'lon joylash, qadash, reaksiya)
- @isroilovs_vlog — kamida admin (obunani tekshirish uchun shart)

## Manzillar
- Admin panel: `WEBAPP_URL/admin/`
- Mini App: `WEBAPP_URL/app/` (BotFather → /newapp yoki Menu Button ga ham shu manzilni qo'ying)
- HTTPS shart (Telegram Mini App talabi). Server: VPS + nginx + certbot, yoki Railway/Render.

## Admin buyruqlari (botda)
/admin • /kitob Nomi | Muallif • /salom_post • /yutuq

## Ma'lumotlar
`data/db.json` — muntazam nusxa (backup) oling.
