# Mobil UI/UX skrinshotlari

Barcha skrinshotlar `feat/task-first-mobile-ux` filialidagi kod bo‘yicha haqiqiy brauzerda (Chrome headless, CDP) olingan. Papka: `docs/screenshots/mobile-task-first-ux/`.

## Muhit va ma’lumotlar haqida halol izoh

- **Demo muhit skrinshotlari** (`admin-*`, `employee-*` prefikslari, `employee-mock-*` dan tashqari): ishlayotgan Next.js ilovasi `demo.admin@androdex.app` va `demo.aziz@androdex.app` demo akkauntlari bilan ochilgan. Faqat o‘qish (login va sahifalarni ko‘rish) bajarilgan, DB ga yozilmagan.
- Hozirgi demo do‘konda vazifalar, xodimlar va faol smenalar soni 0 bo‘lgani uchun bu skrinshotlarda vazifa/xodim ro‘yxatlari **bo‘sh holat** ko‘rinishida qayd etilgan. Bu holat yashirilmagan yoki soxta ma’lumot bilan to‘ldirilmagan.
- **`employee-mock-*` skrinshotlari**: to‘ldirilgan vazifa ro‘yxati, vazifa tafsiloti, rahbar ilovalari, topshiriq natijalari va rahbar izohi kabi holatlarni vizual tekshirish uchun **lokal, xotiradagi vaqtinchalik Supabase REST mock** bilan olingan. Login haqiqiy Supabase orqali o‘tgan, ammo ish stoli/ro‘yxat ma’lumotlari lokal fiksturalardan (o‘ylab topilgan demo vazifalar) olingan; production DB ga hech qanday yozuv yoki o‘zgartirish kiritilmagan.
- Til: barcha skrinshotlar `uz` lokalida. Mavzular: yorug‘ (`light`) va qorong‘i (`dark`).
- Kengliklar: 320px va 390px (mobil), 768px (planshet), 1440px (desktop).

## 1. Administrator — mobil (390px)

| Skrinshot | Tavsif |
| --- | --- |
| `admin-mobile-dashboard.png` | Bosh sahifa: bugungi holat, tezkor amallar, 5 tabli navigatsiya |
| `admin-mobile-dashboard-mid.png` | Tasdiqlashlar / muddati o‘tganlar / hozir ishda bloklari |
| `admin-mobile-dashboard-bottom.png` | Sahifa oxiri: kontent pastki navigatsiya ortida qolmasligi |
| `admin-mobile-tasks.png` | Vazifalar sahifasi (qidiruv doim ko‘rinadi, holat bo‘sh) |
| `admin-mobile-tasks-filters-open.png` | Yig‘iladigan filtrlar ochilgan holati va "Muddati o‘tganlarni belgilash" izohi |
| `admin-mobile-attendance.png` | Davomat sahifasi (bo‘sh holat) |
| `admin-mobile-employees.png` | Xodimlar sahifasi (bo‘sh holat, filtrlar) |
| `admin-mobile-more-sheet.png` | "Yana" varag‘i (yuqori qismi) |
| `admin-mobile-more-sheet-bottom.png` | "Yana" varag‘i pastga aylantirilgan: Tizim bo‘limi, til/mavzu/chiqish |
| `admin-mobile-dashboard-dark.png` | Bosh sahifa — qorong‘i mavzu |
| `admin-mobile-more-sheet-dark.png` | "Yana" varag‘i — qorong‘i mavzu |

## 2. Administrator — tor ekran va planshet

| Skrinshot | Tavsif |
| --- | --- |
| `admin-mobile-dashboard-320.png` | 320px bosh sahifa, gorizontal aylantirish yo‘q |
| `admin-mobile-tasks-filters-open-320.png` | 320px filtrlar paneli |
| `admin-mobile-employees-320.png` | 320px xodimlar |
| `admin-mobile-more-sheet-320.png` | 320px "Yana" varag‘i (bir ustunli, aylantiriladigan) |
| `admin-tablet-dashboard.png` | 768px bosh sahifa |
| `admin-tablet-tasks.png` | 768px vazifalar |
| `admin-tablet-employees.png` | 768px xodimlar |
| `admin-tablet-more-sheet.png` | 768px "Yana" varag‘i |

## 3. Administrator — desktop (1440px)

| Skrinshot | Tavsif |
| --- | --- |
| `admin-desktop-dashboard.png` | Desktop bosh sahifa, yon panel guruhlari |
| `admin-desktop-tasks.png` | Desktop vazifalar |
| `admin-desktop-attendance.png` | Desktop davomat |
| `admin-desktop-employees.png` | Desktop xodimlar |

## 4. Xodim — mobil (390px)

| Skrinshot | Tavsif |
| --- | --- |
| `employee-mobile-dashboard.png` | Bugungi smena, bajarilish ko‘rsatkichi, bugungi vazifalar |
| `employee-mobile-dashboard-mid.png` | Dashboard o‘rta qismi |
| `employee-mobile-tasks.png` | "Mening vazifalarim" (bo‘sh holat) |
| `employee-mobile-tasks-filters-open.png` | Ochilgan filtrlar (bo‘sh holat) |
| `employee-mobile-attendance.png` | Davomat sahifasi |
| `employee-mobile-attendance-mid.png` | Davomat o‘rta qismi |
| `employee-mobile-profile.png` | Profil sahifasi: tezkor bo‘limlar, chiqish, profil formasi |
| `employee-mobile-dashboard-dark.png` | Dashboard — qorong‘i mavzu |
| `employee-mobile-tasks-dark.png` | Vazifalar — qorong‘i mavzu |
| `employee-mobile-profile-dark.png` | Profil — qorong‘i mavzu |

## 5. Xodim — tor ekran va planshet

| Skrinshot | Tavsif |
| --- | --- |
| `employee-mobile-dashboard-320.png` | 320px dashboard |
| `employee-mobile-tasks-320.png` | 320px vazifalar |
| `employee-mobile-attendance-320.png` | 320px davomat |
| `employee-mobile-profile-320.png` | 320px profil |
| `employee-tablet-dashboard.png` | 768px dashboard |
| `employee-tablet-tasks.png` | 768px vazifalar |
| `employee-tablet-attendance.png` | 768px davomat |
| `employee-tablet-profile.png` | 768px profil |

## 6. Xodim — desktop (1440px)

| Skrinshot | Tavsif |
| --- | --- |
| `employee-desktop-dashboard.png` | Desktop dashboard |
| `employee-desktop-tasks.png` | Desktop vazifalar |
| `employee-desktop-attendance.png` | Desktop davomat |
| `employee-desktop-profile.png` | Desktop profil |

## 7. To‘ldirilgan vazifa oqimi — lokal mock ma’lumotlar bilan

| Skrinshot | Tavsif |
| --- | --- |
| `employee-mock-mobile-tasks.png` | 5 ta vazifa kartochkasi: holat, muhimlik, do‘kon, bajaruvchi, muddat |
| `employee-mock-mobile-tasks-bottom.png` | Ro‘yxat oxiri — pastki navigatsiya kontentni to‘smaydi |
| `employee-mock-mobile-task-detail.png` | Vazifa tafsiloti: sarlavha, holat, muddat, mobil metadata paneli |
| `employee-mock-mobile-task-detail-mid.png` | Tavsif, rahbar ilovalari, topshiriq natijasi va "Rahbar izohi" |
| `employee-mock-mobile-task-detail-bottom.png` | Vazifa tafsilotlari va holatlar tarixi |
| `employee-mock-mobile-task-approved.png` | Tasdiqlangan vazifa: rahbar izohi |
| `employee-mock-mobile-task-submitted.png` | Tekshiruvga yuborilgan vazifa holati |
| `employee-mock-mobile-task-overdue.png` | Muddati o‘tgan vazifa: ogohlantirish va jarayon tugmalari |
| `employee-mock-mobile-tasks-320.png` | 320px to‘ldirilgan vazifa kartochkalari |
| `employee-mock-mobile-task-detail-320.png` | 320px vazifa tafsiloti |
| `employee-mock-desktop-tasks.png` | Desktop to‘ldirilgan vazifa ro‘yxati |
| `employee-mock-desktop-task-detail.png` | Desktop vazifa tafsiloti (asosiy + yon panel) |
| `employee-mock-desktop-task-detail-mid.png` | Desktop tafsilot: ilovalar, natija, rahbar izohi |
| `employee-mock-dark-tasks.png` | To‘ldirilgan vazifa ro‘yxati — qorong‘i mavzu |
| `employee-mock-dark-task-detail.png` | Vazifa tafsiloti — qorong‘i mavzu |
