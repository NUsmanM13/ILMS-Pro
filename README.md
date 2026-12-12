# ILMS — Intellektual o'qitish tizimi

**Versiya 5.1.** Universitetni to'liq qamrab oladigan intellektual o'qitish tizimi: **o'qitish** (fan → dars → reja → o'quv element, uch o'qitish rejimi, interaktiv
kontent konstruktori, alohida test markazi) + **universitet boshqaruvi** (kontingent, qabul kvotalari, arizalar, stipendiya, kadrlar/KPI,
so'rovnomalar, ijtimoiy faollik, QR-davomat, hisobotlar, xodim rollari) + **ilmiy-tahliliy modullar** (neyrotarmoq, IRT, pedagogik tajriba).
Dissertatsiya mavzusi: *«Innovatsion yondashuv asosida bo'lajak informatika o'qituvchilarining kasbiy kompetentsiyalarini rivojlantirish
didaktik tizimini takomillashtirish»*. Demo kontent — A.I. Ashirova, «Ta'lim nazariyasi» darsligi (2025).

Kabinetlar: **boshqaruv** (`/admin`, xodim roliga qarab), **o'qituvchi** (`/teacher`), **talaba** (`/dashboard`). Django'dagi ILMS loyihasining **Express.js + SQLite + EJS + Tailwind CSS** asosida to'liq qayta yozilgan versiyasi.
Asl tizimning barcha mantiqi saqlangan, topilgan xatolar tuzatilgan, har bir modul funksionalligi kengaytirilgan.

## Tez ishga tushirish

### Windows: bir bosishda
1. `ILMS-Pro.zip` ni to'liq oching: arxivga o'ng tugma → **Extract All** (Hammasini chiqarish).
2. Ochilgan `ilms-pro` papkasidagi **`ishga_tushirish.bat`** ni ikki marta bosing.

Fayl o'zi:
- Node.js borligini va versiyasini tekshiradi (kamida 22.13). Yo'q yoki eski bo'lsa, Node.js LTS ni avtomatik o'rnatadi:
  avval `winget` orqali, u bo'lmasa nodejs.org dan (`scripts/windows/install-node.ps1`). Administrator ruxsati so'raladi.
- Birinchi marta kerakli paketlarni o'rnatadi (`npm install`, internet kerak).
- Serverni ishga tushiradi va brauzerda `http://localhost:3000` ni ochadi. Birinchi ishga tushishda baza va demo ma'lumotlar yaratiladi.
- Mahalliy tarmoqdagi boshqa kompyuterlar uchun manzilni ko'rsatadi.

Eslatmalar:
- Windows «Windows kompyuteringizni himoya qildi» desa: **Batafsil → Baribir ishga tushirish**.
- Brandmauer ruxsat so'rasa — ruxsat bering (tarmoqdan kirish uchun).
- To'xtatish: **`toxtatish.bat`** ni ikki marta bosing (yoki server oynasida `Ctrl+C` / oynani yopish). Server bazani to'g'ri yopib chiqadi (8 soniyada javob bermasa — majburan to'xtatiladi), server oynasi o'zi yopiladi. Faqat ILMS ning `node.exe` jarayoni to'xtatiladi — portni boshqa dastur band qilgan bo'lsa, unga tegmaydi. PowerShell talab qilinmaydi. Qayta ishga tushirish — `ishga_tushirish.bat` (ma'lumotlar saqlanadi).
- Boshqa portda ishlatilgan bo'lsa: `set PORT=3001` va keyin `toxtatish.bat`.
- Boshqa port: buyruq satrida `set PORT=3001` va keyin `ishga_tushirish.bat`.
- Node.js o'rnatilgandan keyin xato chiqsa, oynani yopib `.bat` ni qayta ishga tushiring (yangi PATH kuchga kirishi uchun).

### Boshqa tizimlar (yoki qo'lda)

```bash
npm install
npm start
```

Brauzerda: **http://localhost:3000**

Birinchi ishga tushirishda baza avtomatik yaratiladi va demo ma'lumotlar bilan to'ldiriladi:

| Foydalanuvchi | Login | Parol |
|---|---|---|
| Bosh administrator — Anorgul Ashirova | `admin` | `Admin12345!` |
| Test talaba — Usman Niyazbekov | `usman` | `Usman12345!` |
| O'qituvchi — Karimov D.A. (Umumiy pedagogika) | `teacher` | `Teacher12345!` |
| Boshqa o'qituvchilar | `g.rahimova`, `sh.aliyev`, `f.nazarova` | `Teacher12345!` |
| Demo talabalar (PP-21, PP-22 guruhlari, 9 ta) | `dilnoza`, `jasur`, `malika`, … | `Student12345!` |

Login ishlamasa: `npm run users` (ro'yxat) yoki `npm run users -- password admin YangiParol123`.

> ⚠️ Production'da demo parollarni darhol o'zgartiring (Profil → Xavfsizlik).

### Talablar
- **Node.js 22.5+** (better-sqlite3 o'rnatilmasa ichki `node:sqlite` avtomatik ishlatiladi)
- Qo'shimcha ma'lumotlar bazasi serveri kerak emas — SQLite fayli `data/` papkasida.

### Buyruqlar

| Buyruq | Vazifasi |
|---|---|
| `npm start` | Serverni ishga tushirish |
| `npm run dev` | O'zgarishlarda avtomatik qayta yuklash (`node --watch`) |
| `npm run users` | Foydalanuvchilar ro'yxati / parolni tiklash (`npm run users -- password <login> <parol>`) |
| `npm run reset` | Bazani va yuklangan fayllarni o'chirib, demo ma'lumotlarni qayta yaratish |
| `npm run build:css` | Tailwind CSS'ni qayta yig'ish (`public/css/app.css` tayyor holda keladi) |
| `npm run watch:css` | Dizayn ustida ishlashda CSS'ni kuzatib yig'ish |
| `npm run verify:stats` | Statistik modulni SciPy etalon qiymatlari bilan solishtirish |
| `npm run sim:cat` | Monte-Karlo simulyatsiyasi: CAT va an'anaviy test aniqligi (RMSE, uzunlik) |
| `npm test` | Avtomatik testlar (`node --test`): baholash, qat'iymas mantiq, IRT, BKT, ZIP-bomba, ruxsatlar, HTTP xavfsizligi |
| `npm run lint` | Statik tekshiruv: sintaksis, xavfli konstruksiyalar, ekranlanmagan EJS chiqishlari, SQL'da bevosita `req.*` |
| `npm run check` | `lint` + `test` (CI'da ham shu ishlaydi: `.github/workflows/ci.yml`) |

Sozlamalar uchun `.env.example` faylini `.env` deb nusxalang.

## Universitet moduli

| Bo'lim | Imkoniyatlar |
|---|---|
| **Tuzilma** | Fakultetlar, kafedralar, yo'nalishlar (bakalavr/magistratura), guruhlar (kurs, til, kurator), semestrlar (joriy semestr) |
| **O'quv yuklamasi** | Semestr × fan × guruh × o'qituvchi × mashg'ulot turi (ma'ruza, amaliy, seminar, laboratoriya) va soatlar |
| **Dars jadvali** | Haftalik setka (6 kun × 7 para), toq/juft haftalar, xonalar; guruh, o'qituvchi va xona bo'yicha **to'qnashuvlar avtomatik tekshiriladi** (ma'ruza potoki bundan mustasno); Excel eksport |
| **Davomat** | O'qituvchi bugungi darsni bir bosishda ochadi: «keldi / kech qoldi / NB / sababli»; mavzu yoziladi; tahrir muddati sozlanadi (standart 7 kun); NB soatlari (1 para = 2 soat), chegaradan oshgan talabalar ogohlantiriladi |
| **Reyting qaydnomasi** | JN (40) + ON (30) + YN (30) = 100; yakuniyga ruxsat (JN+ON ≥ 55%); 5 ballik baho; platforma natijalaridan taklif; chop etish (imzo joylari bilan) va Excel; admin qaydnomani yopadi/ochadi |
| **Talaba kabineti** | Bugungi darslar, haftalik jadval, davomat (fanlar kesimida), baholar va GPA, onlayn kurslar, testlar, topshiriqlar |
| **O'qituvchi kabineti** | Faqat o'z darslari, guruhlari, kurslari, testlari, topshiriqlari va materiallari; guruh jurnali (davomat + ball + platforma) |
| **Kontent ko'rinishi** | Fanga bog'langan kurs/test/topshiriq/papka faqat shu fan o'qitiladigan guruh talabalariga ko'rinadi |
| **Foydalanuvchilar** | Excel/CSV import (talabalar guruh bilan, o'qituvchilar kafedra bilan) — vaqtinchalik parollar Excel'da; birinchi kirishda parolni almashtirish majburiy; «Parolni unutdim» → admin tiklaydi |
| **Test xavfsizligi** | Ochilish/yopilish vaqti, urinishlar soni, oynadan chiqishlar hisobi |
| **Antiplagiat (oddiy)** | Bir xil fayl (SHA-256) yuborgan talabalar baholash markazida belgilanadi |
| **Audit jurnali** | Kirishlar, muvaffaqiyatsiz kirishlar, baholar, davomat, import, o'chirishlar — kim, qachon, qaysi IP'dan |
| **Zaxira nusxa** | Har kuni avtomatik (oxirgi 14 tasi saqlanadi) va qo'lda; admin paneldan yuklab olish |

Ro'yxatdan o'tish standart holda **yopiq** — talabalarni administrator import qiladi (Sozlamalarda ochish mumkin).

## Kirish ma'lumotlari (demo)

| Login | Parol | Rol |
|---|---|---|
| `admin` | `Admin12345!` | Bosh administrator (to'liq huquq) |
| `rektor` | `Staff12345!` | Rektorat: rektorat paneli, KPI, kontingent, hisobotlar |
| `dekan` | `Staff12345!` | Dekanat: jadval, qaydnomalar, buyruqlar, arizalar, magistratura |
| `registrator` | `Staff12345!` | Registrator ofisi: kontingent, kvotalar, diplomlar, arizalar, integratsiya |
| `kadrlar` | `Staff12345!` | Kadrlar bo'limi: malaka oshirish, attestatsiya, KPI |
| `buxgalter` | `Staff12345!` | Buxgalteriya: kontrakt, to'lovlar, stipendiya, turar joy |
| `tyutor` | `Staff12345!` | Tyutor: o'z guruhlari, ijtimoiy faollik, arizalar |
| `metodist` | `Staff12345!` | O'quv-uslubiy bo'lim: kontent konstruktori, test banklari, ilmiy modullar |
| `teacher` | `Teacher12345!` | O'qituvchi Karimov D.A. («Ta'lim nazariyasi» fani egasi) |
| `g.rahimova`, `sh.aliyev`, `f.nazarova`, `s.xolmatov` | `Teacher12345!` | Boshqa o'qituvchilar |
| `usman` | `Usman12345!` | Talaba (PP-21) |
| `dilnoza`, `malika`, … | `Student12345!` | Boshqa talabalar |

Har bir xodim roli faqat ruxsat etilgan bo'limlarni ko'radi (`src/lib/perms.js`) — menyu ham, marshrutlar ham tekshiriladi.

## Demo kontent: «Ta'lim nazariyasi» darsligi

Seeder (`npm run reset`) A.I. Ashirovaning «Ta'lim nazariyasi» darsligidan (2025, 400 bet) olingan tuzilmaviy kontentni yuklaydi
(`scripts/content/talim-nazariyasi.json`):

| Ko'rsatkich | Qiymat |
|---|---|
| Darslar (boblar) | 22 (I–XXII bob) |
| Rejalar (paragraflar) | 85 |
| O'quv elementlar | 223 (har birida kontent bloklari va 5 ta test) |
| Element testlari | 1 115 (6 tur: bitta javob, bir nechta javob, to'g'ri/noto'g'ri, bo'sh joy, tartiblash, moslashtirish) |
| Test banki | 22 ta bob banki (628 savol, 3/4/5 darajalar) + yakuniy test (darslikdagi 28 test + bob savollari) |
| Amaliy ishlar | 15 ta (adaptiv rejimning murakkab darajasiga biriktirilgan) |
| Glossariy | 188 atama (element bloklarida va chatbot bilimlar bazasida) |

Bitta fan uch rejimda: **Ta'lim nazariyasi** (elementar), **… (adaptiv)** — 22 × 3 daraja, **… (neyrotarmoq)** — majburiy/qo'shimcha elementlar.
Qo'shimcha: «Umumiy psixologiya» (Rahimova) kursi va boshqa fanlar test banklari.

> **Muhim:** element va bank savollari darslik matnidan **avtomatik** yaratilgan (cloze, ta'rif, glossariy atamalari asosida). Ular
> to'g'ri, lekin metodik jihatdan tekshirilmagan — o'qituvchi konstruktorda tahrirlashi tavsiya etiladi.

Shuningdek demo universitet: 3 fakultet (shu jumladan «Fizika-matematika va informatika», «Informatika o'qitish metodikasi» yo'nalishi),
guruhlar, o'qituvchilar, ~60 talaba (hudud, ta'lim shakli, fuqarolik, ijtimoiy toifa, JShShIR), jadval, davomat, qaydnomalar, o'quv reja,
kontrakt, turar joy, bitiruvchilar va diplomlar, magistrlik dissertatsiyalari, qabul kvotalari, arizalar, so'rovnomalar, stipendiya,
ijtimoiy faollik, nashrlar, malaka oshirish va attestatsiya; IOM-23 (tajriba) va IOM-24 (nazorat) guruhlari bilan pedagogik tajriba.

## O'quv tuzilmasi va uch rejim

**Fan → Dars → Reja → O'quv element.** Har bir element — kontent bloklari (sarlavha, matn, ro'yxat, eslatma/ta'rif, iqtibos, rasm, video,
audio, fayl, jadval, kod, formula, akkordeon, topshiriq, havola, ajratgich) va test savollari.

### 1. Elementar — qat'iymas (fuzzy) mantiq
Har bir element 5 ta testdan iborat, har biri 0,2 ball: element bahosi **μ ∈ {0; 0,2; …; 1}**, μ ≥ 0,6 bo'lsa o'zlashtirilgan
(chegara sozlanadi). Qayta topshirish mumkin — eng yuqori ball saqlanadi. Reja → dars → fan bahosi **Mamdani xulosasi** bilan
(kirishlar: o'rtacha A va eng zaif bo'lak W; «past / o'rta / yuqori» termlari; 7 qoida; centroid defazzifikatsiya, [0;1] ga normallashtirilgan;
5 ballik shkala). Kurs sahifasida qat'iymas baholash paneli va zaif elementlar ro'yxati. Kod: `src/services/fuzzy.js`.

### 2. Adaptiv — uch daraja
Har bir dars uchta ma'ruzadan iborat: **oddiy → o'rtacha → murakkab**, har birining testi bor. Daraja testidan (≥ 60%) o'tilsa keyingi
daraja/dars ochiladi; qulflangan darajaga kirish va javob yuborish bloklangan. Yuqori darajada 2 marta yiqilsa — oldingi darajani
takrorlash tavsiya etiladi. Konstruktorda yangi dars qo'shilganda uch daraja avtomatik yaratiladi.

### 3. Neyrotarmoq — majburiy elementlar
Har bir element **1** (majburiy) yoki **0** (qo'shimcha) deb belgilanadi. Majburiy element o'zlashtirilmaguncha (≥ 80%) unga bog'liq
elementlar yopiq — talaba sababi va to'siq elementga yo'naltiriladi. Har bir talaba × element uchun bilim modeli:
**BKT** → **darajali unutish egri chizig'i** → **neyron tarmoq (MLP)** birinchi urinishda o'zlashtirish ehtimolini bashorat qiladi;
tavsiyalar: keyingi qadam, qayta o'zlashtirish, tayanch mavzuni mustahkamlash, o'tkazib yuborish mumkin. Formulalar:
[`docs/ILMIY_METODIKA.md`](docs/ILMIY_METODIKA.md).

### Kontent konstruktori (`/teacher/builder`, `/admin/builder`)
To'liq interaktiv muharrir: dars/reja/element daraxti (**sudrab tashlash** bilan tartiblash va boshqa darsga ko'chirish, ikki marta bosib
nomlash, nusxalash), blok palitrasi (bosish yoki ro'yxatga sudrash), bloklarni sudrab tartiblash, rasm/audio/fayl yuklash,
markdown asboblari, 6 turdagi savol muharriri (elementar rejimda 5 ta savol talab qilinadi), avtomatik saqlash (3 s), Ctrl+S,
«Talaba ko'rinishi», nashr qilish/qoralamaga qaytarish. O'qituvchi faqat o'z fanlarini tahrirlaydi.

### 4. Test markazi (alohida modul)
Test banklari kurs bo'limlariga (dars) bog'lanadi. Uchta tur: **oddiy**, **adaptive** — IRT (2PL) asosidagi kompyuterlashtirilgan adaptiv test: θ — EAP baho, keyingi savol — maksimal
Fisher axboroti, SE(θ) ≤ 0.30 bo'lganda to'xtaydi, natija — test xarakteristik funksiyasi bo'yicha (`/admin/irt` — kalibrlash), **koeffitsiyentli**.
**Tuzatildi:** adaptive test yakunida yiqilish (`history.count()` xatosi), fanda 25 tadan kam savol bo'lsa yiqilish, savollar tugaganda yiqilish,
koeffitsiyentli ball foizga keltirilmasligi. **Yangi:** savollar sessiyada emas, bazada saqlanadi (sahifani yangilash/qayta yuborish natijani buzmaydi),
vaqt chegarasi va taymer, tugallanmagan imtihonni davom ettirish, javoblar tahlili va izohlar, fan reytingi, klaviatura bilan javob berish, tarix.

### 5. Amaliy va mustaqil topshiriqlar
**Yangi:** muddat nazorati (kechikkan javob belgilanadi yoki sozlamaga ko'ra rad etiladi), baholanmaguncha javobni yangilash yoki qaytarib olish,
o'qituvchi uchun **Baholash markazi** (tezkor baho tugmalari, taqriz), baholanganda talabaga bildirishnoma.

### 6. Fayllar tizimi (Drive)
Papkalar, materiallar va uyga vazifalar. **Yangi:** drag & drop yuklash, fayl turi va hajmi tekshiruvi, talaba o'z faylini o'chira oladi,
yangi material haqida bildirishnoma. Fayllar endi ochiq `/media/` orqali emas, **huquq tekshiruvi bilan** beriladi.

### 7. Chatbot va boshqalar
Bilimlar bazasi asosidagi yordamchi: sinonimlar (vergul bilan), apostrof normalizatsiyasi, eng aniq moslik, noaniq qidiruv, takliflar, suhbat tarixi.
Shuningdek: dashboard (faollik grafigi, seriya, reyting o'rni), umumiy reyting, tekshiriladigan sertifikat (`/verify/KOD`),
Word (.docx) hisobot, global qidiruv, bildirishnomalar, profil, yorug'/qorong'i mavzu.

## Universitet boshqaruvi bo'limlari (5.0)

| Bo'lim | Imkoniyatlar |
|---|---|
| **Kontingent** (`/admin/contingent`) | Fakultet, yo'nalish, kurs, ta'lim shakli, to'lov turi, jins, fuqarolik, hudud, ijtimoiy toifa filtrlari va taqsimotlari; Excel |
| **Qabul kvotalari** | Grant/kontrakt o'rinlari; hujjat SHA-256 xeshi, PIN bilan ichki elektron imzo, vazirlikka yuborish holati (E-imzo ulanishi uchun joy) |
| **Talaba harakati** | Buyruqlar (o'qishga qabul, guruh/kursga o'tkazish, akademik ta'til va undan qaytarish, chetlashtirish, bitiruv, boshqa OTMga o'tkazish) — avvalgi versiyadan |
| **Magistratura** | Dissertatsiya mavzusi, ilmiy rahbar, bosqich, foiz, oldindan himoya va himoya sanalari |
| **Bitiruvchilar** | Diplom reyestri: seriya, raqam, qayd raqami, imtiyozli diplom; Excel |
| **Kadrlar va KPI** | Malaka oshirish, attestatsiya; o'qituvchi KPI (100 ball): nashrlar 25, malaka 10, attestatsiya 10, yuklama 15, o'zlashtirish 15, so'rovnoma 15, kontent 10 |
| **Stipendiya** | O'zlashtirish (GPA) va ijtimoiy toifa asosida hisoblash, oylik generatsiya (takrorlanmaydi), to'lov belgisi |
| **Elektron arizalar** | Ma'lumotnoma, akademik ta'til, turar joy, ko'chirish, qayta o'qish, grant…; fayl ilovasi; ko'rib chiqish, ARZ-raqam, bildirishnoma, chop etiladigan ma'lumotnoma |
| **So'rovnomalar** | «O'qituvchi talaba nigohida» va boshqalar: shkala/tanlov/matn savollari; HMAC bilan anonim respondent; natijalar o'qituvchida va KPI'da |
| **Ijtimoiy faollik** | Talaba tadbir yuboradi → tyutor (faqat o'z guruhlari) tasdiqlaydi → ball va reyting |
| **QR-davomat** | O'qituvchi bugungi dars uchun QR ochadi: kod har 30 soniyada yangilanadi (HMAC token), talaba telefon kamerasi bilan skanerlaydi; faqat o'z guruhi |
| **Rektorat paneli** | Kontingent, davomat, o'zlashtirish, sifat, qarzlar, kontrakt, stipendiya, arizalar, nashrlar, KPI yetakchilari |
| **Statistik hisobotlar** | 8 ta Excel hisobot: kontingent, davomat, o'zlashtirish, moliya, kadrlar, ijtimoiy faollik, stipendiya, arizalar |
| **Integratsiyalar** | OneID, vazirlik axborot tizimi API, E-imzo sozlamalari (kalitlar uchun joy) va vazirlik formatidagi talabalar JSON eksporti |
| **Maxsus imkoniyatlar** | Shrift o'lchami (4 daraja), yuqori kontrast, oq-qora rejim, animatsiyalarsiz — davlat veb-saytlari talablariga mos |

## Ilmiy-tahliliy modullar (4.2)

| Modul | Algoritm | Sahifa |
|---|---|---|
| Neyrotarmoq | BKT + darajali unutish + MLP + ZPD foydalilik funksiyasi | `/learn/neural`, `/teacher/neuro`, `/admin/neuro` |
| Adaptiv test | IRT 2PL, EAP, maksimal axborot, PROX + EAP–MLE kalibrlash | `/quiz`, `/teacher/irt`, `/admin/irt` |
| Pedagogik tajriba | Uelch t, Mann–Uitni U, Pirson χ², Levene, Cohen d / Hedges g (95% IO), quvvat, Hake ⟨g⟩, η | `/teacher/experiments`, `/admin/experiments` |

Batafsil: [`docs/ILMIY_METODIKA.md`](docs/ILMIY_METODIKA.md). **Diqqat:** demo bazadagi o'quv tarixi, test javoblari va tajriba ballari —
**sintetik** (generativ model bilan yaratilgan); dissertatsiya uchun real tajriba ma'lumotlari to'planishi shart.

## Baholash formulasi (yagona)

```
Oraliq  = max(Elementar %, Adaptive %, Neyrotarmoq tayanch %)
Joriy   = baholangan topshiriqlar o'rtachasi
Yakuniy = tugallangan imtihonlar o'rtachasi
Umumiy  = ((Oraliq + Joriy) / 2) × 50% + Yakuniy × 50%
```

Asl loyihada dashboard, sertifikat va Word eksportida **uch xil formula** bor edi — endi hammasi bitta funksiyadan (`src/services/stats.js`).
Yakuniy ulushi va sertifikat chegarasi admin sozlamalaridan o'zgartiriladi.

## Boshqaruv paneli (`/admin`) va o'qituvchi kabineti (`/teacher`)
Barcha jadvallar uchun CRUD, qidiruv, filtrlar, saralash, sahifalash, **Excel eksport**, ommaviy o'chirish;
kurs konstruktori, savollarni ommaviy import, talabalar reytingi, baholash markazi, sozlamalar.
O'qituvchi o'z kabinetida faqat o'ziga tegishli yozuvlarni ko'radi va tahrirlaydi (server tomonda tekshiriladi);
tuzilma, foydalanuvchilar, jadval, sozlamalar, audit va zaxira — faqat administrator.

## Akademik jarayon va universitet xizmatlari (4.0)

| Bo'lim | Imkoniyatlar |
|---|---|
| **Fanga xos baholash** | Har bir fanga alohida JN / ON1 / ON2 / YN taqsimoti (yig'indi 100 tekshiriladi); ikkinchi oraliq nazorat; nazorat shakli — imtihon yoki sinov |
| **Akademik qarzlar** | Tugagan yoki qaydnomasi yopilgan semestrlarda 55 dan past / YN ga kirmagan natijalar avtomatik aniqlanadi; Excel |
| **Qayta topshirish** | Qarzdorlarga ommaviy sana va qabul qiluvchi belgilash; o'qituvchi natijani kiritadi (55+ — o'tdi), «kelmadi»; transkriptga yoziladi |
| **Apellyatsiya** | Talaba asos va ilova bilan ariza beradi; fan o'qituvchisi yoki admin qaror chiqaradi, ball qaydnomaga avtomatik yoziladi |
| **O'quv reja** | Yo'nalish bo'yicha 8 (12 gacha) semestrlik reja: kredit, soat, nazorat shakli, tanlov fanlari; talaba o'z rejasida holatni ko'radi |
| **Transkript va diplom ilovasi** | Barcha semestrlar, kreditlar, GPA, qayta topshirishlar; chop etishga tayyor shakl |
| **Imtihonlar jadvali** | ON / YN / qayta topshirish: sana, vaqt, xona, shakl, komissiya; guruh, xona va rais to'qnashuvi tekshiriladi; talabaga xabar |
| **Jadval vositalari** | Avtomatik tuzish (to'qnashuvsiz, kunlar bo'yicha tekis, potok), bayram kunlari, darsni bekor qilish / ko'chirish / o'rinbosar o'qituvchi — talaba va o'qituvchiga xabar, haftalik jadvalda ko'rinadi; o'rinbosar davomat oladi |
| **Sababli qoldirish** | Talaba ma'lumotnoma yuklaydi; tasdiqlanganda davrdagi NB lar avtomatik «sababli» ga o'zgaradi |
| **Antiplagiat** | Bir xil fayl (SHA-256) + matn o'xshashligi (5 so'zli bo'laklar, %): txt, docx, odt, pptx, oddiy PDF |
| **Proktoring** | Test bankida yoqiladi: kamera suratlari (sozlanadigan oraliq), oynadan chiqish, nusxalash/qo'yish qayd etiladi; hisobotni faqat test egasi va admin ko'radi |
| **To'lov-kontrakt** | Shartnomalar (kontrakt, super-kontrakt, imtiyoz %), to'lovlar, qarzdorlik guruhlar kesimida, bank ko'chirmasini Excel'dan import, talaba kabinetida balans |
| **Turar joy** | Binolar (jins bo'yicha), xonalar sig'imi, joylashtirish/chiqarish, bandlik, talaba kabinetida xona va xonadoshlar |
| **Kadrlar** | Ilmiy daraja, unvon, stavka, ish turi, ishga kirgan sana; o'quv yuklamasining stavka me'yoriga nisbati; Excel |
| **Ilmiy ishlar** | Nashrlar reyestri (Scopus, WoS, OAK, ...), o'qituvchi o'zi kiritadi; kafedra va yillar kesimida hisobot |
| **Buyruqlar** | Qabul, guruhdan guruhga o'tkazish, keyingi kursga o'tkazish, akademik ta'til, chetlashtirish, bitirish; qo'llanganda talaba holati va guruhi avtomatik o'zgaradi, chop etish shakli |

## Tillar
Interfeys ikki yozuvda: **o'zbek (lotin)** va **o'zbek (kirill)**. Yozuv yuqori paneldagi 🌐 tugmasi bilan almashtiriladi
(kirish sahifasida ham bor), tanlov profilda saqlanadi.
- Kirill — to'liq avtomatik transliteratsiya (interfeys, o'quv kontenti, bildirishnomalar, chatbot javoblari, Excel sarlavhalari).
- Loginlar, kodlar, xona raqamlari va qisqartmalar (ILMS, JN, PP-21) o'zgartirilmaydi.
- Chet ismlar va so'zlar uchun istisnolar lug'ati: `src/i18n/oz-exceptions.js` (masalan, Vygotskiy → Выготский).

## Cheklovlar (joriy etishdan oldin)
- OneID (OAuth), SMS (Eskiz) va vazirlik API mijozlari yozilgan, lekin rasmiy kalitlarsiz sinab bo'lmaydi: kalitlarni kiritib, «Ulanishni tekshirish»
  tugmasi bilan sinang. Kvota imzosi — ichki elektron tasdiq (parol bilan qayta tasdiqlash + HMAC-SHA256 muhr); malakali ERI (E-IMZO) emas.
- Darslikdan olingan test savollari avtomatik yaratilgan — metodik ekspertizadan o'tkazish kerak.
- Parol tiklash va bildirishnomalar tizim ichida (SMTP/SMS yuborish yo'q).
- Antiplagiat faqat shu topshiriq javoblarini o'zaro solishtiradi (internet va boshqa bazalar bilan emas); skaner qilingan PDF/rasm matni o'qilmaydi.
- Proktoring — kamera suratlari va hodisalar; kamera o'chsa javob qabul qilinmaydi, qoidabuzarliklar chegarasi oshsa test avtomatik yakunlanadi;
  yuzni avtomatik tanish va jonli kuzatuv yo'q.
- To'lovlar bank bilan avtomatik bog'lanmagan (ko'chirma Excel orqali import qilinadi).
- SQLite bir serverda yuzlab bir vaqtdagi foydalanuvchiga yetadi; minglab talaba uchun yuklama sinovi va kerak bo'lsa PostgreSQL'ga o'tish tavsiya etiladi.
- Joriy etishdan oldin pilot (1–2 fakultet, bir semestr) va xavfsizlik auditi tavsiya etiladi.

## Xavfsizlik (5.1 — mustaqil audit bo'yicha kuchaytirilgan)
- **Fayllar (IDOR)** — har bir fayl biriktirilgan yozuv bo'yicha tekshiriladi (`src/lib/fileAccess.js`): topshiriq javobi, apellyatsiya,
  tibbiy ma'lumotnoma, proktoring surati, ariza — faqat egasi va shu yozuvni ko'rishga haqli xodim; boshqalarga «404» (fayl borligi oshkor qilinmaydi).
  Konstruktorda faqat o'zi yuklagan faylga havola qilish mumkin.
- **Xodim rollari** — har bir rol faqat o'z bo'limlari (`src/lib/perms.js`); registrator — faqat talaba hisoblari, kadrlar — faqat o'qituvchilar
  (administratorlarni ko'rmaydi, o'zgartira olmaydi, o'chira olmaydi); talaba ma'lumotlari (`/students/:id`, Word eksport) — faqat ruxsati borlarga, tyutor — o'z guruhlari.
- **Autentifikatsiya** — `scrypt`; IP+login va hisob bo'yicha bloklash (taqsimlangan brute-force), SQLite'dagi umumiy hisoblagichlar (bir nechta jarayonda ham);
  muhim amallar (kvota imzosi, bazani tiklash) parol bilan qayta tasdiqlanadi; OneID kirishi `state` bilan.
- **Production** — bo'sh bazada demo hisoblar yaratilmaydi: bitta administrator (tasodifiy parol, birinchi kirishda almashtirish);
  demo ma'lumot qolgan bo'lsa barcha hisoblar parolni almashtirishga majburlanadi; kirish sahifasida demo parollar ko'rsatilmaydi.
- **DoS** — IP bo'yicha umumiy chegaralar (daqiqasiga 600 so'rov / 120 o'zgartirish), ZIP-bomba himoyasi (xlsx/docx/pdf ochilganda hajm cheklovi),
  so'rov tanasi va parametrlar soni cheklangan, og'ir hisob (neyron tarmoqni o'qitish) — Worker Thread'da, fayl xeshi — oqim orqali.
- **Sarlavhalar** — qat'iy CSP (tashqi skript/shriftsiz: Inter shrifti o'z serverimizda), HSTS (HTTPS'da), COOP/CORP, `nosniff`, `X-Frame-Options`,
  Permissions-Policy; faqat GET/HEAD/POST; open redirect himoyasi.
- **Ma'lumotlar** — integratsiya kalitlari AES-256-GCM bilan shifrlangan; QR-davomat: HMAC token (30 s), qurilma cookie (bir telefondan bitta talaba),
  ixtiyoriy universitet tarmog'i IP cheklovi, shubhali IP belgisi.
- CSRF, sessiya fiksatsiyasi himoyasi, `httpOnly`/`SameSite` cookie, HTML allowlist tozalash (XSS), yuklanadigan fayl turlari va hajmi cheklangan.

## Zaxira nusxa va tiklash
Har kuni avtomatik nusxa (`data/backups/`). **Tiklash** — «Zaxira nusxalar» sahifasida: parol bilan tasdiqlanadi, nusxa butunligi (`integrity_check`,
kerakli jadvallar, faol administrator) tekshiriladi, server qayta ishga tushganda baza ochilishidan oldin qo'llanadi; joriy holat «prerestore» nusxa sifatida saqlanadi.
Docker'da (`RESTART_ON_RESTORE=1`) tizim avtomatik qayta ishga tushadi.

## Unumdorlik
- SQLite WAL rejimi, indekslar, tayyorlangan so'rovlar keshi
- Kurslar, reyting, stipendiya, tyutor va qarzdorlik hisoblarida N+1 so'rovlar yo'q (guruhlangan SQL, bir martalik yuklash)
- Antiplagiat natijasi javob yuborilganda fon rejimida hisoblanib saqlanadi — baholash sahifasi O(N²) hisoblamaydi
- Versiyalangan migratsiyalar (`schema_migrations`); sozlamalar keshi 3 soniyalik (bir nechta jarayon uchun)
- gzip siqish, statik fayllar uchun uzoq muddatli kesh, production'da shablon keshi
- Tashqi JS kutubxonalarsiz (vanilla JS ~20 KB), ikonkalar inline SVG

## Production
```bash
cp .env.example .env      # SESSION_SECRET, PUBLIC_URL, ADMIN_PASSWORD ni to'ldiring
NODE_ENV=production npm start
```
yoki Docker: `docker compose up -d` (root bo'lmagan foydalanuvchi, faqat o'qiladigan fayl tizimi, `no-new-privileges`, sog'liq tekshiruvi).
HTTPS teskari proksi namunasi: `deploy/nginx.conf` (so'rovlar chastotasi, sekin so'rov taymautlari). Nginx orqasida `.env` da `TRUST_PROXY=1` va `SECURE_COOKIES=1`.
`uploads/` papkasini alohida zaxiralang.

## Tuzilma
```
server.js               — kirish nuqtasi
src/app.js              — Express sozlamalari, middleware, xatolar
src/config.js           — muhit sozlamalari
src/db/                 — SQLite ulanishi va sxema
src/lib/                — xavfsizlik, sessiya, yuklash, sanitizatsiya, format, ikonkalar
src/services/           — biznes mantiq: o'qitish, imtihon, statistika, chatbot, hisobot
src/routes/             — marshrutlar (auth, core, learn, quiz, practical, drive, admin, teacher, panel)
src/services/university.js — jadval, to'qnashuvlar, davomat, qaydnoma mantiqi
src/services/academic.js   — qarzlar, qayta topshirish, transkript, imtihonlar, avto-jadval, antiplagiat, kontrakt, buyruqlar
src/routes/academic.js     — yuqoridagi modullar sahifalari (admin, o'qituvchi, talaba)
src/routes/office.js       — universitet boshqaruvi bo'limlari (kontingent, kvota, arizalar, stipendiya, KPI, so'rovnoma, QR, hisobotlar)
src/routes/builder.js      — kontent konstruktori sahifalari va JSON API
src/services/content.js    — kontent bloklari va 6 turdagi savollar (tozalash, baholash)
src/services/fuzzy.js      — qat'iymas mantiq (Mamdani)
src/lib/perms.js           — xodim rollari va ruxsatlar
src/lib/qr.js              — QR-kod generatori (tashqi kutubxonasiz)
src/lib/fileAccess.js      — fayllarga kirish siyosati (IDOR himoyasi)
src/lib/safezip.js         — xavfsiz ZIP o'quvchi (ZIP-bomba himoyasi)
src/lib/grading.js         — yagona baholash shkalasi
src/lib/secretbox.js       — maxfiy sozlamalarni shifrlash (AES-256-GCM)
src/services/integrations.js — OneID, vazirlik API, SMS, E-IMZO mijozlari
src/workers/               — fon vazifalari (Worker Thread: neyron tarmoqni o'qitish)
test/                      — avtomatik testlar (node --test)
deploy/nginx.conf          — HTTPS teskari proksi namunasi
public/js/builder.js       — konstruktor (drag-drop, avtosaqlash)
scripts/content/talim-nazariyasi.json — darslikdan olingan kontent
src/admin/              — admin resurslari va umumiy CRUD dvigateli
src/styles/app.css      — Tailwind manbasi
views/                  — EJS shablonlar
public/                 — tayyor CSS, JS, rasmlar
scripts/                — demo ma'lumotlar va CSS yig'ish
```

Eski Django manzillari (`/elementar/lessons/`, `/adaptive/`, `/neural/` va h.k.) yangilariga avtomatik yo'naltiriladi.
