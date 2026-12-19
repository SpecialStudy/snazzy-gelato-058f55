# -*- coding: utf-8 -*-
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

doc = Document()

# Page setup
for section in doc.sections:
    section.top_margin = Cm(2)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(1.5)

style = doc.styles['Normal']
style.font.name = 'Times New Roman'
style.font.size = Pt(12)

def para(text, bold=False, italic=False, size=None, align=None, space_after=6):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    if size:
        run.font.size = Pt(size)
    if align:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    return p

def bullet(text):
    p = doc.add_paragraph(text, style='List Bullet')
    p.paragraph_format.space_after = Pt(3)
    return p

def numbered(text):
    p = doc.add_paragraph(text, style='List Number')
    p.paragraph_format.space_after = Pt(3)
    return p

def h(text, level=1):
    p = doc.add_heading(text, level=level)
    for r in p.runs:
        r.font.name = 'Times New Roman'
        r.font.color.rgb = RGBColor(0, 0, 0)
    return p

# Title block
para("O‘ZBEKISTON RESPUBLIKASI OLIY TA’LIM, FAN VA INNOVATSIYALAR VAZIRLIGI",
     bold=True, size=11, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para("TOSHKENT DAVLAT IQTISODIYOT UNIVERSITETI", bold=True, size=11,
     align=WD_ALIGN_PARAGRAPH.CENTER, space_after=12)

para("AMALIY MASHG‘ULOT UCHUN QO‘LLANMA", bold=True, size=16,
     align=WD_ALIGN_PARAGRAPH.CENTER, space_after=4)
para("Mavzu: Ma’lumotlar yig‘ish", bold=True, size=14,
     align=WD_ALIGN_PARAGRAPH.CENTER, space_after=12)

para("Fan: Iqtisodiyotda ma’lumotlar tahlili", align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para("Mashg‘ulot turi: Amaliy", align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para("Guruh: O 6-01-25 IQT", align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
para("O‘qituvchi: Xabibullayev I. N.", align=WD_ALIGN_PARAGRAPH.CENTER, space_after=12)

h("1. Mashg‘ulot maqsadi", 1)
para("Talabalarda iqtisodiy tadqiqot uchun ma’lumotlarni rejalashtirish, yig‘ish, "
     "hujjatlashtirish va dastlabki sifat nazoratidan o‘tkazish ko‘nikmalarini shakllantirish. "
     "Mashg‘ulot yakunida talaba o‘zi tanlagan iqtisodiy masala bo‘yicha ma’lumot manbasini "
     "asoslay oladi, tanlanma sxemasini tanlaydi va yig‘ilgan ma’lumotlarni keyingi tahlilga "
     "tayyor holda topshiradi.")

h("2. Nazariy qism", 1)

h("2.1. Ma’lumotlar va ularning turlari", 2)
para("Iqtisodiy tahlil sifati avvalo ma’lumot sifatiga bog‘liq. Ma’lumotlar quyidagicha tasniflanadi:")
bullet("miqdoriy (sonli) va sifat (kategorik) ma’lumotlar;")
bullet("birlamchi (tadqiqotchi o‘zi yig‘adigan) va ikkilamchi (tayyor manbalardan olinadigan) ma’lumotlar;")
bullet("kesim (bir davr) va vaqt seriyasi (bir necha davr) ma’lumotlari;")
bullet("panel ma’lumotlar — bir necha obyekt bo‘yicha bir necha davr kuzatuvlari.")

h("2.2. Ma’lumot yig‘ish usullari", 2)
bullet("So‘rov (anketa, intervyu) — uy xo‘jaliklari, korxona rahbarlari va iste’molchilar fikrini o‘rganishda.")
bullet("Kuzatuv — bozor narxlari, savdo nuqtalari faoliyati kabi jarayonlarni bevosita qayd etish.")
bullet("Eksperiment — narx, reklama yoki rag‘batlantirishning natijaga ta’sirini sinash.")
bullet("Ma’muriy va statistik ma’lumotlar — Davlat statistika qo‘mitasi, Markaziy bank, soliq organlari hisobotlari.")
bullet("Ochiq ma’lumotlar va API — Jahon banki, IMF, FRED, data.gov platformalari.")
bullet("Raqamli izlar — onlayn savdo, to‘lov tizimlari va ijtimoiy tarmoq ma’lumotlari.")

h("2.3. Tanlanma va reprezentativlik", 2)
para("Bosh to‘plamdan tanlanma olishda quyidagi sxemalar qo‘llanadi:")
bullet("tasodifiy (oddiy) tanlanma;")
bullet("qatlamli tanlanma — to‘plamni hudud, daromad yoki tarmoq bo‘yicha guruhlarga bo‘lib olish;")
bullet("klasterli tanlanma — tuman, korxona yoki guruhlarni butunlay tanlash;")
bullet("qulaylik tanlanmasi — tez, lekin reprezentativlik kafolatlanmaydi.")
para("Tanlanma hajmi aniqlik talabiga, dispersiyaga va xatolik darajasiga bog‘liq. "
     "Odatda ishonch darajasi 95% va xatolik ±5% qabul qilinadi.")

h("2.4. Ma’lumot sifati mezonlari", 2)
bullet("to‘liqlik — kuzatuvlar va o‘zgaruvchilar bo‘yicha bo‘shliqlar yo‘qligi;")
bullet("aniqlik — qiymatlarning haqiqiy holatga mosligi;")
bullet("izchillik — o‘lchov birliklari va ta’riflarning bir xilligi;")
bullet("dolzarblik — ma’lumotning tadqiqot davriga mosligi;")
bullet("ishonchlilik — takroriy o‘lchovda natijaning barqarorligi.")

h("2.5. Instrumentlar va tadqiqot etikasi", 2)
para("So‘rov o‘tkazishda KoboToolbox, Google Forms, MS Forms yoki Excel asosidagi shakllardan "
     "foydalanish mumkin. Anketa savollari sodda, bir ma’noli va yetakchi bo‘lmagan tarzda "
     "tuzilishi lozim. Respondentning roziligi olinishi, shaxsiy ma’lumotlar yashirilishi va "
     "natijalar faqat ilmiy maqsadda ishlatilishi shart.")

doc.add_page_break()

h("3. Amaliy topshiriq", 1)
para("Talaba quyidagi bosqichlarni mustaqil bajaradi va natijalarni bitta hisobotda topshiradi.")
numbered("Tadqiqot savolini shakllantirish: o‘lchanadigan ko‘rsatkichni tanlang "
         "(masalan, “uy xo‘jaligi oylik iste’mol xarajatlari”).")
numbered("Ma’lumot manbasini asoslash: birlamchi yoki ikkilamchi manba, tanlanish sababi.")
numbered("Tanlanma sxemasini tanlash: hajmi, qatlamlari va tanlash qadamlarini yozing.")
numbered("Anketa tuzish: 8–10 savol, kamida iki ochiq va uch yopiq savol, "
         "bitta Likert shkalali savol bo‘lsin.")
numbered("Pilot sinov: 5 respondentda sinab, tushunarsiz savollarni qayta ishlang.")
numbered("Ma’lumotlarni yig‘ish va tozalash: bo‘sh qiymatlar, dublikatlar va "
         "chetga chiqishlarni qayd eting.")
numbered("Natijani topshirish: tozalangan ma’lumotlar jadvali (Excel) va 1–2 betlik "
         "uslubiy izoh.")

h("4. Baholash mezonlari", 1)
table = doc.add_table(rows=1, cols=3)
table.style = 'Table Grid'
hdr = table.rows[0].cells
hdr[0].text = "Mezon"
hdr[1].text = "Ball"
hdr[2].text = "Izoh"
for criterion, score, note in [
    ("Tadqiqot savoli va manba asoslanishi", "20", "mantiqiy bog‘liqlik"),
    ("Tanlanma sxemasi", "20", "reprezentativlik"),
    ("Anketa sifati", "25", "savollar aniqligi"),
    ("Ma’lumotlarni tozalash", "20", "hujjatlashtirish"),
    ("Hisobot va xulosa", "15", "tahliliy izoh"),
]:
    cells = table.add_row().cells
    cells[0].text = criterion
    cells[1].text = score
    cells[2].text = note

para("")
para("Jami: 100 ball.", bold=True)

h("5. Nazorat savollari", 1)
bullet("Birlamchi va ikkilamchi ma’lumotlar orasidagi farqni misollar bilan tushuntiring.")
bullet("Qatlamli tanlanma qaysi hollarda oddiy tasodifiy tanlanmadan afzal?")
bullet("Tanlanma hajmi qanday omillarga bog‘liq?")
bullet("Ma’lumotlardagi chetga chiqishlarni aniqlash va hal qilish yo‘llarini ayting.")
bullet("So‘rov o‘tkazishda qanday etik talablar bajarilishi kerak?")
bullet("Ochiq ma’lumotlar manbalaridan iqtisodiy tadqiqotda foydalanishning afzallik va kamchiliklari.")

h("6. Adabiyotlar", 1)
bullet("Wooldridge J. M. Introductory Econometrics: A Modern Approach. – Cengage, 2020.")
bullet("Iqtisodiyotda ma’lumotlar tahlili: o‘quv qo‘llanma. – Toshkent: TDIU, 2024.")
bullet("O‘zbekiston Respublikasi Prezidenti huzuridagi Statistika agentligi rasmiy sayti: stat.uz")
bullet("World Bank Open Data: data.worldbank.org")
bullet("IMF Data: data.imf.org")

out = r"C:\Users\Inomjon\Documents\Default Project\Amaliy_Malumotlar_yigish.docx"
doc.save(out)
print("saved", out)
