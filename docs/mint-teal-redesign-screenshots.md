# Mint-teal redesign skrinshotlari (v1.2.0)

Barcha skrinshotlar `feat/mint-teal-redesign` filialidagi kod bo‘yicha haqiqiy brauzerda (Chrome headless, CDP) olingan. Papka: `docs/screenshots/mint-teal-redesign/`.

## Muhit va ma’lumotlar haqida halol izoh

- **Demo muhit skrinshotlari** (`admin-*`, `employee-*`, `login-*`, `landing-*`): ishlayotgan Next.js ilovasi `demo.admin@androdex.app` va `demo.aziz@androdex.app` demo akkauntlari bilan ochilgan. Faqat o‘qish (login va sahifalarni ko‘rish) bajarilgan, DB ga yozilmagan.
- Demo do‘konda vazifalar va xodimlar soni cheklangan; `employee-mobile-*` va `admin-mobile-*` bo‘sh holatlarni ham, mavjud yozuvlarni ham ko‘rsatadi.
- **`employee-mock-*` skrinshotlari**: to‘ldirilgan vazifa ro‘yxati, vazifa tafsiloti, rahbar ilovalari va topshiriq natijalarini vizual tekshirish uchun **lokal, xotiradagi vaqtinchalik Supabase REST mock** bilan olingan. Login haqiqiy Supabase orqali o‘tgan, ma’lumotlar lokal fiksturalardan; production DB ga hech qanday yozuv kiritilmagan.
- Til: barcha skrinshotlar `uz` lokalida. Mavzular: yorug‘ (`light`) va qorong‘i (`dark`).
- Kengliklar: 320px va 390px (mobil), 1440px (desktop).

## 1. Administrator — mobil (390px)

| Skrinshot | Tavsif |
| --- | --- |
| `admin-mobile-dashboard.png` | Mint hero, sana pill, tezkor amal pill tugmalari, bugungi holat 3 ustunli kartalar |
| `admin-mobile-dashboard-mid.png` | Tasdiqlashlar / muddati o‘tganlar / hozir ishda bloklari |
| `admin-mobile-dashboard-bottom.png` | Sahifa oxiri: kontent suzuvchi pill navigatsiya ortida qolmaydi |
| `admin-mobile-tasks.png` | Vazifalar sahifasi: pill qidiruv, filtr tugmasi, DateBlock kartalar |
| `admin-mobile-tasks-filters-open.png` | Ochilgan filtrlar, pill selectlar va "Muddati o‘tganlarni belgilash" |
| `admin-mobile-attendance.png` | Davomat sahifasi |
| `admin-mobile-employees.png` | Xodimlar sahifasi (pill qidiruv va filtrlar, mobil kartalar) |
| `admin-mobile-more-sheet.png` | "Yana" varag‘i (yumaloq 32px burchaklar, pill sozlamalar) |
| `admin-mobile-more-sheet-bottom.png` | "Yana" varag‘i pastga aylantirilgan: til/mavzu/chiqish |
| `admin-mobile-dashboard-dark.png` | Bosh sahifa — qorong‘i mavzu |
| `admin-mobile-more-sheet-dark.png` | "Yana" varag‘i — qorong‘i mavzu |

## 2. Administrator — tor ekran (320px)

| Skrinshot | Tavsif |
| --- | --- |
| `admin-mobile-dashboard-320.png` | 320px bosh sahifa, gorizontal aylantirish yo‘q |
| `admin-mobile-tasks-filters-open-320.png` | 320px filtrlar paneli |
| `admin-mobile-employees-320.png` | 320px xodimlar |
| `admin-mobile-more-sheet-320.png` | 320px "Yana" varag‘i |

## 3. Administrator — desktop (1440px)

| Skrinshot | Tavsif |
| --- | --- |
| `admin-desktop-dashboard.png` | To‘q teal yon panel, mint faol pill, mint hero va StatStrip kartalar |
| `admin-desktop-tasks.png` | Desktop vazifalar ro‘yxati |
| `admin-desktop-attendance.png` | Desktop davomat |
| `admin-desktop-employees.png` | Desktop xodimlar jadvali |

## 4. Xodim — mobil (390px)

| Skrinshot | Tavsif |
| --- | --- |
| `employee-mobile-dashboard.png` | Mint hero, smena tile, bajarilish ProgressRing, bugungi vazifalar |
| `employee-mobile-dashboard-mid.png` | Dashboard o‘rta qismi |
| `employee-mobile-tasks.png` | "Mening vazifalarim" ro‘yxati |
| `employee-mobile-tasks-filters-open.png` | Ochilgan filtrlar |
| `employee-mobile-task-detail.png` | Vazifa tafsiloti (MetaItem ikonka tilelari, pill havolalar) |
| `employee-mobile-attendance.png` | Davomat sahifasi |
| `employee-mobile-attendance-mid.png` | Davomat tarixi kartalari (DateBlock) |
| `employee-mobile-profile.png` | Profil: mint hero va pill havolalar |

## 5. Xodim — to‘ldirilgan mock ma’lumotlar

| Skrinshot | Tavsif |
| --- | --- |
| `employee-mock-mobile-tasks.png` | 5 ta vazifa ro‘yxati, DateBlock va badge'lar |
| `employee-mock-mobile-tasks-mid.png` | Ro‘yxat o‘rta qismi |
| `employee-mock-mobile-tasks-bottom.png` | Ro‘yxat oxiri |
| `employee-mock-mobile-task-detail.png` | Vazifa tafsiloti |
| `employee-mock-mobile-task-detail-mid.png` | Tafsilot o‘rta qismi (biriktirmalar) |
| `employee-mock-mobile-task-detail-bottom.png` | Tafsilot pastki qismi |
| `employee-mock-mobile-task-submitted.png` | Topshirilgan holat |
| `employee-mock-mobile-task-approved.png` | Tasdiqlangan holat |
| `employee-mock-mobile-task-overdue.png` | Muddati o‘tgan holat |
| `employee-mock-dark-tasks.png` | Qorong‘i mavzudagi vazifalar ro‘yxati |
| `employee-mock-dark-task-detail.png` | Qorong‘i mavzudagi vazifa tafsiloti |
| `employee-mock-desktop-tasks.png` | Desktop vazifalar ro‘yxati (mock) |
| `employee-mock-desktop-task-detail.png` | Desktop vazifa tafsiloti (mock) |
| `employee-mock-desktop-task-detail-mid.png` | Desktop tafsilot o‘rta qismi |

## 6. Xodim — desktop (1440px)

| Skrinshot | Tavsif |
| --- | --- |
| `employee-desktop-dashboard.png` | Desktop bosh sahifa |
| `employee-desktop-tasks.png` | Desktop vazifalar |
| `employee-desktop-attendance.png` | Desktop davomat |
| `employee-desktop-profile.png` | Desktop profil |

## 7. Login va landing

| Skrinshot | Tavsif |
| --- | --- |
| `login-desktop.png` | Ikki ustunli login: to‘q teal panel + oq mint forma |
| `login-mobile.png` | Mobil login kartasi |
| `landing-desktop.png` | Landing: mint glow hero, rol kartalari, to‘q xavfsizlik bloki |
| `landing-mobile.png` | Mobil landing |
| `landing-mobile-mid.png` | Mobil landing o‘rta qismi |
