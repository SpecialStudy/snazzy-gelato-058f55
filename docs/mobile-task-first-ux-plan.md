# Mobil UI/UX va vazifa-birinchi arxitektura rejasi

Filial: `feat/task-first-mobile-ux` (`main` dan ajratilgan, merge qilinmagan, productionga chiqarilmagan).
Maqsad: mavjud dizayn identifikati (to‘q navy, indigo urg‘u, `#D4AF37` brend aksenti), i18n (uz/ru/en) va Supabase RLS/ruxsat qoidalarini saqlagan holda mobil interfeysni vazifa-birinchi qilish.

## 1. Navigatsiya xaritasi

| Rol | Mobil pastki navigatsiya (4/5) | Boshqa modullar qayerda |
| --- | --- | --- |
| Xodim | Asosiy · Mening vazifalarim · Davomat · Profil | Profil sahifasidagi tezkor bo‘limlar: Rejalar, Samaradorlik, Bonus/jarimalar, Bildirishnomalar, Sozlamalar; til/mavzu/chiqish Profilda |
| Administrator | Asosiy · Vazifalar · Davomat · Xodimlar · Yana | "Yana" varag‘i: Tasdiqlashlar, Do‘konlar, Hisobotlar, Rejalar, Samaradorlik, Bonus/jarimalar, Audit (super admin), Bildirishnomalar, Profil, Sozlamalar + til/mavzu/chiqish |

- Desktop yon paneldagi barcha bo‘limlar saqlanadi, faqat guruhlanish tartiblashtiriladi (Ish maydoni / Boshqaruv / Tahlil / Tizim).
- Boshqaruv modullari (Do‘konlar, Xodimlar, Tasdiqlashlar, Hisobotlar, Audit) xodim navigatsiyasida umuman ko‘rinmaydi.
- Xavfsizlik serverda o‘zgarmaydi: mavjud `requireAuth`, `requireAdmin`, `assertStoreManage`, RLS va RPC Validatsiyalari.

## 2. Xodim bosh sahifasi (vazifa-birinchi)

1. Bugungi smena holati (belgilanish/yakunlash havolasi).
2. **Bugungi vazifalar** (muddati bugun tugaydigan ochiq vazifalar) — sarlavha, holat, muhimlik, muddat, do‘kon.
3. **Muddati o‘tgan vazifalar**.
4. **Bajarilish ko‘rsatkichi** (tasdiqlangan / tasdiqlangan + ochiq; bugun bajarilganlar soni).
5. **Yaqin muddatlar**.
6. **Muhim bildirishnomalar** (o‘qilmagan, oxirgi 3 ta).
7. **Davr tahlili** (sana oralig‘i filtri): davr statistikasi, grafiklar (yig‘iladigan), shaxsiy samaradorlik.

## 3. Administrator bosh sahifasi

1. Tezkor amallar: Vazifa yaratish (asosiy), Xodim qo‘shish, Hisobotlar.
2. **Bugungi holat**: ochiq vazifalar, tasdiqlash kutilmoqda, muddati o‘tganlar, bugun belgilanganlar/kechikkanlar, bugun bajarilganlar, xodimlar.
3. **Tasdiqlash kutilmoqda** ro‘yxati (vazifa sahifasiga havola).
4. **Muddati o‘tgan vazifalar** ro‘yxati.
5. **Hozir ishda** (smenada, chiqmagan xodimlar).
6. **Davomat istisnolari** (bugun kechikkan / erta chiqqanlar).
7. **Davr tahlili** (sana oralig‘i filtri izchil qo‘llanadi): davr KPI, grafiklar, xodimlar reytingi.

- Sana filtri: sana maydoni o‘zgarganda avtomatik `custom` davrga o‘tadi; `storeComparison` ham tanlangan davr bo‘yicha hisoblanadi (formula o‘zgarmaydi), vazifa holati diagrammasi tanlangan davrda muddati keladigan vazifalar bo‘yicha.
- "Bugungi holat" ko‘rsatkichlari ataylab davr filtriga bog‘lanmagan (ular "bugun" ma’nosini saqlaydi).

## 4. Vazifalar sahifasi

- Qidiruv doim ko‘rinadi; status/muhimlik/do‘kon/muddat/“mening” filtrlari tor ekranda yig‘iladigan "Filtrlar" panelida (faol filtrlar soni ko‘rsatiladi, tozalash tugmasi bor).
- "Qayta hisoblash" aslida `refresh_overdue_tasks()` RPC si: muddati o‘tgan ochiq vazifalarni `overdue` holatiga o‘tkazadi. Shuning uchun nomi "Muddati o‘tganlarni belgilash" deb aniqlashtirildi va izoh qo‘shildi; funksiya saqlanadi.
- Xodim uchun sarlavha "Mening vazifalarim"; vazifa kartochkalari: sarlavha, holat, muhimlik, do‘kon, bajaruvchi, muddat; mobil uchun kattaroq bosish maydonlari.

## 5. Xodimlar

- Mobil: jadval o‘rniga kartochkalar (ism, pochta, telefon, rol, do‘konlar, hisob holati) + "Profilni ko‘rish", "Vazifalari" (`/tasks?assignee=...`), "Tahrirlash".
- Desktop jadvali saqlanadi; qidiruv/rol/do‘kon filtrlari saqlanadi.

## 6. Davomat

- Selfi serverda ixtiyoriy (RPC `p_photo_path` null bo‘lishi mumkin) — UI ham ixtiyoriy deb ko‘rsatadi, lekin halol tushuntiradi: brauzer fayl tanlash oynasi qurilmaga qarab kamera yoki galereyani ochadi; bu real vaqtli kamera tekshiruvi emas.
- Kirishda geozona (do‘kon koordinatasi bo‘lsa) server tomonidan majburiy tekshiriladi; chiqishda joylashuv mavjud bo‘lsa masofa qayd etiladi (geozona chiqishda majburiy emas — mavjud RPC xatti-harakati saqlanadi).
- Joylashuv holatlari aniq ko‘rsatiladi: aniqlanmagan / ruxsat so‘ralmoqda / aniqlandi (koordinata, aniqlik, do‘kongacha taxminiy masofa, hudud ichida/tashqarida) / ruxsat berilmadi yoki xatolik. Serverdagi tekshiruv ustuvorligi matnda aytiladi.
- Davomat tarixi mobil qurilmada kartochkalar bilan (gorizontal aylantirishsiz), desktopda jadval bilan.

## 7. Vazifa tafsiloti

- Mobil uchun yuqorida qisqa metadata paneli (do‘kon, muddat, bajaruvchi, yaratgan).
- Tavsif + rahbar ilovalari (mavjud `task_attachments` yuklab olinadi), jarayon tugmalari, topshiriqlar tarixi va rahbar izohi ("Rahbar izohi" sarlavhasi bilan).

## 8. Xavfsiz hududlar (safe area)

- `viewport-fit=cover` allaqachon mavjud; asosiy kontent pastki paddingi `calc(6.75rem + env(safe-area-inset-bottom))` ga tenglashtiriladi, pastki nav `env(safe-area-inset-bottom)` ni hisobga oladi.
- "Yana" varag‘i skroll maydoni `min-h-0` bilan tuzatiladi; Escape bilan yopish qo‘shiladi; til/mavzu/chiqish pastki blokda doim ko‘rinadi.
- Xodim avatari endi Profilga olib boradi; administrator avatari "Yana" varag‘ini ochadi.

## 9. Tekshiruv

- `npm run typecheck` — o‘tdi.
- `npm run lint` — xatosiz (mavjud baseline ogohlantirishlari bilan).
- `npm test` — 12 ta fayl, 91 ta test o‘tdi.
- `npm run build` — muvaffaqiyatli; barcha marshrutlar, jumladan `/profile`, `/tasks`, `/tasks/[id]`, `/dashboard` yig‘ildi.
- 320px / 390px / 768px / 1440px kengliklarda skrinshotlar (yorug‘/qorong‘i mavzu) olindi; barcha tekshirilgan sahifalarda gorizontal overflow yo‘q, pastki nav kontentni to‘smaydi (dashboard oxirida kontent va nav orasida ~25px bo‘sh joy o‘lchandi).
- To‘ldirilgan vazifa ro‘yxati/tafsiloti ko‘rinishlari production DB ga yozmasdan, lokal vaqtinchalik mock bilan tekshirildi.
- Skrinshotlar indeksi va izohlari: [mobile-task-first-ux-screenshots.md](./mobile-task-first-ux-screenshots.md).
- Production Supabase/DB ga hech qanday o‘zgartirish kiritilmagan, deploy qilinmagan.
