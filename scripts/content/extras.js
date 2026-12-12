'use strict';
/* Topshiriqlar, papkalar (materiallar bilan) va chatbot bilimlari */

const assignments = [
  {
    title: 'Dars ishlanmasi: aralash dars loyihasi',
    task_type: 'practical',
    days: 6,
    description: `O'zingiz tanlagan fan va mavzu bo'yicha 45 daqiqalik aralash (kombinatsiyalashgan) darsning to'liq ishlanmasini tayyorlang.

Talablar:
• Darsning ta'limiy, tarbiyaviy va rivojlantiruvchi maqsadlari
• Bloom taksonomiyasiga mos, o'lchanadigan o'quv natijalari (kamida 3 ta)
• Dars bosqichlari va vaqt taqsimoti
• Kamida 2 ta interfaol metod
• Baholash mezonlari

Javob: Word yoki PDF fayl.`,
  },
  {
    title: 'Texnologik xarita tuzish',
    task_type: 'practical',
    days: 9,
    description: `«Dars ishlanmasi» topshirig'idagi mavzu asosida texnologik xarita tuzing.

Jadval ustunlari: bosqich, vaqt, o'qituvchi faoliyati, o'quvchi faoliyati, metod va vositalar, kutilayotgan natija.

Javob: Word, Excel yoki PDF.`,
  },
  {
    title: 'Pedagogik keys tahlili',
    task_type: 'practical',
    days: 4,
    description: `Keys: «7-sinf o'quvchisi Sardor so'nggi bir oyda darslarga tayyorlanmay keladi, sinfdoshlari bilan janjallashadi, o'qituvchiga qo'pol javob qaytaradi. Ilgari a'lochi bo'lgan.»

Topshiriq:
1. Muammoning mumkin bo'lgan sabablarini (pedagogik, psixologik, ijtimoiy) aniqlang
2. Yosh davri xususiyatlarini hisobga oling
3. Sinf rahbari uchun 2 haftalik harakat rejasini tuzing
4. Ota-onalar bilan suhbat rejasini yozing

Hajmi: 2–3 bet.`,
  },
  {
    title: 'Kuzatuv kundaligi: o\'qituvchi muloqot uslubi',
    task_type: 'practical',
    days: 12,
    description: `Amaliyot maktabida (yoki video dars asosida) 2 ta darsni kuzating.

Kuzatuv varag'ida qayd eting:
• O'qituvchining muloqot uslubi (avtoritar, demokratik, liberal belgilari)
• Verbal va noverbal vositalar
• O'quvchilar faolligi va sinf iqlimi
• Pedagogik takt namunalari

Xulosa: kuchli tomonlar va tavsiyalar.`,
  },
  {
    title: 'Psixodiagnostik metodika o\'tkazish va tahlil',
    task_type: 'practical',
    days: 15,
    description: `Rozilik asosida 3–5 nafar ishtirokchi bilan diqqat yoki xotira hajmini aniqlovchi oddiy metodikani o'tkazing (masalan, 10 so'zni yodlash).

Hisobotda:
• Metodika tavsifi va yo'riqnoma
• Natijalar jadvali (ismlar o'rniga kodlar — konfidensiallik!)
• Natijalarni yosh xususiyatlari bilan bog'lab tahlil qilish
• Etik tamoyillarga qanday rioya qilinganini yozing`,
  },
  {
    title: 'Referat: Sharq mutafakkirlarining pedagogik merosi',
    task_type: 'independent',
    days: 10,
    description: `5–7 betlik referat tayyorlang.

Reja:
1. Kirish
2. Abu Nasr Forobiy va Abu Ali ibn Sinoning ta'lim haqidagi qarashlari
3. Yusuf Xos Hojib va Abdulla Avloniy merosida tarbiya masalalari
4. Bu g'oyalarning zamonaviy ta'limdagi ahamiyati
5. Xulosa va adabiyotlar ro'yxati`,
  },
  {
    title: 'Esse: «Men qanday o\'qituvchi bo\'lmoqchiman?»',
    task_type: 'independent',
    days: 7,
    description: `2 betgacha esse yozing.

Quyidagilarni yoriting:
• Kasbni tanlash sabablari
• Ideal o'qituvchi sifatlari (pedagogik mahorat komponentlari asosida)
• O'zingizdagi kuchli tomonlar va rivojlantirish kerak bo'lgan sifatlar
• Kasbiy kuyishning oldini olish bo'yicha shaxsiy rejangiz`,
  },
  {
    title: 'Taqdimot: Yosh davrlari taqqoslama jadvali',
    task_type: 'independent',
    days: 13,
    description: `Go'daklikdan ilk o'spirinlikkacha bo'lgan davrlar bo'yicha taqqoslama jadval va 10–12 slaydli taqdimot tayyorlang.

Har bir davr uchun: yosh chegarasi, yetakchi faoliyat, psixologik yangi hosilalar, krizis, Piaje va Erikson bosqichlari, pedagogik tavsiyalar.`,
  },
  {
    title: 'Interfaol metodlar bank-to\'plami',
    task_type: 'independent',
    days: 18,
    description: `Kamida 8 ta interfaol metod bo'yicha qisqa qo'llanma tuzing.

Har bir metod uchun: maqsadi, bosqichlari, vaqti, kerakli vositalar, qaysi mavzuda qo'llash mumkinligi va bitta aniq misol.`,
  },
  {
    title: 'Mustaqil ish: Bloom taksonomiyasi bo\'yicha savollar',
    task_type: 'independent',
    days: -3,
    description: `O'z mutaxassisligingiz bo'yicha bitta mavzu tanlang va Bloom taksonomiyasining 6 darajasining har biriga 2 tadan savol yoki topshiriq tuzing (jami 12 ta).

Har bir savol yonida daraja va ishlatilgan harakat fe'lini ko'rsating.`,
  },
];

const folders = [
  {
    name: "1-mavzu: Pedagogika fanining predmeti va vazifalari",
    description: "Asosiy tushunchalar, pedagogika fanlari tizimi va tadqiqot metodlari.",
    materials: [
      { title: "Ma'ruza matni", file: "1-maruza_Pedagogika_predmeti.md", is_assignment: 0, body: "# Pedagogika fanining predmeti\n\n## Reja\n1. Pedagogika — tarbiya haqidagi fan\n2. Asosiy tushunchalar: tarbiya, ta'lim, ma'lumot, rivojlanish\n3. Pedagogika fanlari tizimi\n4. Tadqiqot metodlari\n\n## Tayanch tushunchalar\n- **Tarbiya** — shaxsni maqsadli shakllantirish\n- **Ta'lim** — bilim, ko'nikma, malakalarni egallash jarayoni\n- **Ma'lumot** — egallangan bilimlar tizimi\n\n## Nazorat savollari\n1. Pedagogikaning predmeti nima?\n2. Tarbiya va ta'limning farqi nimada?\n3. Pedagogik eksperiment qanday o'tkaziladi?\n" },
      { title: "1-uyga vazifa", file: "1-uyga_vazifa.txt", is_assignment: 1, body: "1-UYGA VAZIFA\n\n\"Pedagogika\", \"tarbiya\", \"ta'lim\", \"ma'lumot\", \"rivojlanish\" tushunchalari o'rtasidagi bog'liqlikni klaster ko'rinishida tasvirlang.\nHar bir tushunchaga 2 tadan hayotiy misol keltiring.\n\nJavobni shu papkaga yuklang.\n" },
    ],
  },
  {
    name: "2-mavzu: Psixologiya fani va metodlari",
    description: "Psixik hodisalar tasnifi, psixologiya tarixi va tadqiqot metodlari.",
    materials: [
      { title: "Ma'ruza matni", file: "2-maruza_Psixologiya_metodlari.md", is_assignment: 0, body: "# Psixologiya fani va metodlari\n\n## Psixik hodisalar\n| Guruh | Misollar |\n|---|---|\n| Jarayonlar | sezgi, idrok, xotira, tafakkur |\n| Holatlar | charchoq, xavotir, ilhom |\n| Xususiyatlar | temperament, xarakter, qobiliyat |\n\n## Metodlar\n- Kuzatish\n- Eksperiment (laboratoriya, tabiiy)\n- So'rov va test\n- Faoliyat mahsulini tahlil qilish\n" },
      { title: "Kuzatuv varag'i (shablon)", file: "Kuzatuv_varagi_shablon.txt", is_assignment: 0, body: "KUZATUV VARAG'I\n\nKuzatuvchi: ____________  Sana: ________\nSinf: ______  Fan: ____________\n\n1. Kuzatuv maqsadi:\n2. O'quvchilar faolligi (1-5):\n3. Diqqat barqarorligi belgilari:\n4. Emotsional holat:\n5. Xulosa va tavsiyalar:\n" },
    ],
  },
  {
    name: "3-mavzu: Tarbiya nazariyasi",
    description: "Tarbiya maqsadi, tamoyillari va metodlari; oila va maktab hamkorligi.",
    materials: [
      { title: "Ma'ruza matni", file: "3-maruza_Tarbiya_nazariyasi.md", is_assignment: 0, body: "# Tarbiya nazariyasi\n\n## Tarbiya metodlari guruhlari\n1. Ongni shakllantirish (suhbat, tushuntirish, ibrat)\n2. Faoliyatni tashkil etish (mashq, odatlantirish, topshiriq)\n3. Rag'batlantirish (musobaqa, rag'bat)\n4. Nazorat va o'z-o'zini nazorat\n\n> \"Tarbiya biz uchun yo hayot — yo mamot, yo najot — yo halokat, yo saodat — yo falokat masalasidir.\" — Abdulla Avloniy\n" },
      { title: "Uyga vazifa: tarbiyaviy tadbir ssenariysi", file: "3-uyga_vazifa.txt", is_assignment: 1, body: "UYGA VAZIFA\n\nSinf soati uchun tarbiyaviy tadbir ssenariysini tuzing (mavzu: \"Kitob — bilim manbai\" yoki o'zingiz tanlagan mavzu).\nMaqsad, kutilayotgan natija, bosqichlar va qo'llaniladigan tarbiya metodlarini ko'rsating.\n" },
    ],
  },
  {
    name: "4-mavzu: Bilish jarayonlari",
    description: "Sezgi, idrok, diqqat, xotira, tafakkur va nutq.",
    materials: [
      { title: "Ma'ruza matni", file: "4-maruza_Bilish_jarayonlari.md", is_assignment: 0, body: "# Bilish jarayonlari\n\n- **Sezgi** — alohida xususiyatlarni aks ettirish\n- **Idrok** — yaxlit obraz\n- **Diqqat** — ixtiyorsiz, ixtiyoriy, ixtiyoriydan keyingi\n- **Xotira** — qisqa muddatli xotira hajmi 7 ± 2 (J. Miller)\n- **Tafakkur** — analiz, sintez, taqqoslash, abstraksiya, umumlashtirish\n\n## Amaliy mashq\nDiqqat hajmini aniqlash: 1 soniya ichida ko'rsatilgan obyektlar sonini yozib olish.\n" },
      { title: "Amaliy mashg'ulot: xotira metodikasi", file: "4-amaliy_Xotira_metodikasi.txt", is_assignment: 1, body: "AMALIY MASHG'ULOT\n\n\"10 so'zni yodlash\" (A.R. Luriya) metodikasini o'zaro juftlikda o'tkazing.\nSo'zlar: o'rmon, non, deraza, stul, suv, aka, qo'ziqorin, igna, asal, olov.\n5 ta takrorlashdagi natijalar grafigini chizing va xulosa yozing.\n" },
    ],
  },
  {
    name: "5-mavzu: Didaktika asoslari",
    description: "Didaktik tamoyillar, ta'lim metodlari, shakllari va dars turlari.",
    materials: [
      { title: "Ma'ruza matni", file: "5-maruza_Didaktika.md", is_assignment: 0, body: "# Didaktika asoslari\n\n## Didaktik tamoyillar\n- Ilmiylik\n- Tizimlilik va izchillik\n- Ko'rgazmalilik\n- Onglilik va faollik\n- Tushunarlilik\n- Mustahkamlik\n- Nazariya va amaliyot birligi\n\n## Dars turlari\nYangi bilim berish, mustahkamlash, takrorlash-umumlashtirish, nazorat, aralash dars.\n" },
    ],
  },
  {
    name: "6-mavzu: Yosh davrlari psixologiyasi",
    description: "Rivojlanish nazariyalari va yosh davrlarining xususiyatlari.",
    materials: [
      { title: "Ma'ruza matni", file: "6-maruza_Yosh_davrlari.md", is_assignment: 0, body: "# Yosh davrlari\n\n| Davr | Yetakchi faoliyat |\n|---|---|\n| Go'daklik (0–1) | Bevosita emotsional muloqot |\n| Ilk bolalik (1–3) | Predmetli-manipulyativ faoliyat |\n| Maktabgacha (3–7) | Syujetli-rolli o'yin |\n| Kichik maktab (7–11) | O'quv faoliyati |\n| O'smirlik (11–15) | Tengdoshlar bilan intim-shaxsiy muloqot |\n| Ilk o'spirinlik (15–18) | O'quv-kasbiy faoliyat |\n" },
      { title: "Uyga vazifa: Piaje bosqichlari", file: "6-uyga_vazifa.txt", is_assignment: 1, body: "UYGA VAZIFA\n\nPiajening 4 bosqichi uchun bittadan kundalik hayotdan misol keltiring.\n\"Saqlanish\" tajribasini 5 va 8 yoshli bolalar bilan (ota-ona roziligi bilan) o'tkazib, natijani tasvirlab bering.\n" },
    ],
  },
  {
    name: "7-mavzu: Pedagogik texnologiyalar",
    description: "Texnologik yondashuv, Bloom taksonomiyasi va dars loyihalash.",
    materials: [
      { title: "Ma'ruza matni", file: "7-maruza_Pedagogik_texnologiyalar.md", is_assignment: 0, body: "# Pedagogik texnologiyalar\n\n## Belgilari\nKonseptuallik, tizimlilik, boshqariluvchanlik, samaradorlik, takrorlanuvchanlik.\n\n## Bloom taksonomiyasi (2001)\nEslash → Tushunish → Qo'llash → Tahlil → Baholash → Yaratish\n\n## Fe'llar banki\n- Eslash: sanab bering, aytib bering\n- Tahlil: taqqoslang, farqlang\n- Yaratish: loyihalang, ishlab chiqing\n" },
      { title: "Texnologik xarita shabloni", file: "Texnologik_xarita_shablon.csv", is_assignment: 0, body: "Bosqich;Vaqt;O'qituvchi faoliyati;O'quvchi faoliyati;Metod va vositalar;Natija\nKirish;5 daq;;;;\nAsosiy qism;30 daq;;;;\nYakuniy qism;10 daq;;;;\n" },
    ],
  },
  {
    name: "8-mavzu: Interfaol metodlar",
    description: "Aqliy hujum, klaster, keys-stadi, zigzag va boshqa metodlar.",
    materials: [
      { title: "Metodlar qo'llanmasi", file: "8-Interfaol_metodlar_qollanma.md", is_assignment: 0, body: "# Interfaol metodlar\n\n## Aqliy hujum\nTanqid yo'q → ko'p g'oya → g'oyalarni birlashtirish → baholash.\n\n## Klaster\nMarkaziy tushuncha → bog'liq tushunchalar shoxlari.\n\n## Keys-stadi\nTanishish → muammoni aniqlash → yechimlar → himoya → xulosa.\n\n## Zigzag\nAsosiy guruh → ekspert guruhi → asosiy guruhga qaytib o'rgatish.\n" },
      { title: "Keys to'plami", file: "8-Pedagogik_keyslar.txt", is_assignment: 1, body: "PEDAGOGIK KEYSLAR\n\n1-keys. Darsda bir o'quvchi doimo boshqalarni chalg'itadi.\n2-keys. Ota-ona farzandining bahosidan norozi bo'lib, maktabga keldi.\n3-keys. Sinfda bir o'quvchi tengdoshlari tomonidan chetlatilmoqda.\n\nBittasini tanlab, yechim rejasini yozing va shu papkaga yuklang.\n" },
    ],
  },
  {
    name: "9-mavzu: Ijtimoiy psixologiya va muloqot",
    description: "Muloqot tuzilishi, guruh psixologiyasi, liderlik va konfliktlar.",
    materials: [
      { title: "Ma'ruza matni", file: "9-maruza_Muloqot_va_konflikt.md", is_assignment: 0, body: "# Muloqot va konflikt\n\n## Muloqotning tomonlari (G.M. Andreyeva)\nKommunikativ, interaktiv, perseptiv.\n\n## Konfliktda xulq strategiyalari (Tomas–Kilmenn)\nRaqobat, moslashish, qochish, murosa, hamkorlik.\n\n## \"Men-xabar\" formulasi\n\"Qachonki ..., men ... his qilaman, chunki ... . Men ... bo'lishini istardim.\"\n" },
    ],
  },
  {
    name: "10-mavzu: Psixodiagnostika va psixologik maslahat",
    description: "Test sifati mezonlari, diagnostika etikasi, maslahat texnikalari, stress va kasbiy kuyish.",
    materials: [
      { title: "Ma'ruza matni", file: "10-maruza_Psixodiagnostika.md", is_assignment: 0, body: "# Psixodiagnostika\n\n## Test sifati\n- Validlik\n- Ishonchlilik\n- Standartlashtirish\n- Normalar\n\n## Etik tamoyillar\nIxtiyoriylik, konfidensiallik, zarar yetkazmaslik, kompetentlik.\n\n## Faol tinglash\nOchiq savollar, perefraz, his-tuyg'ularni aks ettirish, umumlashtirish.\n" },
      { title: "Xabardor rozilik shakli (namuna)", file: "Xabardor_rozilik_namuna.txt", is_assignment: 0, body: "XABARDOR ROZILIK\n\nMen, __________________, psixodiagnostik tadqiqot maqsadi bilan tanishdim.\nIshtirok ixtiyoriy ekanligi va istalgan vaqtda rad etishim mumkinligi menga tushuntirildi.\nNatijalar maxfiy saqlanadi va faqat umumlashtirilgan holda foydalaniladi.\n\nImzo: ________   Sana: ________\n" },
    ],
  },
];

// [kategoriya, kalit so'zlar (vergul bilan), javob]
const bot = [
  // --- Platforma ---
  ['Platforma', 'ilms, platforma', "ILMS — pedagogika va psixologiya yo'nalishi talabalari uchun intellektual o'quv platformasi. Unda Elementar, Adaptive va Neyrotarmoq kurslari, Test markazi, Amaliy topshiriqlar, Fayllar tizimi va shu yordamchi chatbot mavjud."],
  ['Platforma', 'elementar', "Elementar kurslarda (Umumiy pedagogika, Umumiy psixologiya) darslarni istalgan tartibda o'rganasiz. Har bir dars oxiridagi testga to'g'ri javob bersangiz, dars bajarilgan hisoblanadi."],
  ['Platforma', 'adaptive, adaptiv kurs', "Adaptive kurslarda (Yosh davrlari psixologiyasi, Pedagogik texnologiyalar va mahorat) bosqichlar ketma-ket ochiladi: oldingi bosqich testidan o'tmaguningizcha keyingisi qulflangan bo'ladi."],
  ['Platforma', "neyro, neural, neyrotarmoq, tavsiya", "Neyrotarmoq kurslarida tizim har bir mavzu bo'yicha bilim darajangizni (BKT modeli) va unutish egri chizig'ini hisoblaydi; neyron tarmoq keyingi mavzuni muvaffaqiyatli o'zlashtirish ehtimolini bashorat qiladi. Shunga ko'ra qiyinroq mavzuga to'g'ridan-to'g'ri o'tish yoki qayta o'zlashtirish tavsiya etiladi. Progress «★ Tayanch» elementlar bo'yicha hisoblanadi. Qo'shimcha mavzular ixtiyoriy — tizim sizga keyingi muhim qadamni tavsiya qiladi."],
  ['Platforma', 'test markazi, test turlari, imtihon', "Test markazida 4 ta fan bor: Umumiy pedagogika, Umumiy psixologiya, Yosh va pedagogik psixologiya, Pedagogik texnologiyalar va mahorat. Test turlari: Oddiy, Adaptive (qiyinlik 3–5 darajada moslashadi) va Koeffitsiyentli."],
  ['Platforma', 'topshiriq yuborish, javob yuborish, amaliy topshiriq', "«Amaliy topshiriqlar» bo'limida topshiriqni oching, faylni tanlang va «Javobni yuborish» tugmasini bosing. Baholanmaguncha javobingizni yangilashingiz yoki qaytarib olishingiz mumkin."],
  ['Platforma', 'fayllar, drive, material', "«Fayllar tizimi»da har bir mavzu uchun papka bor: ma'ruza matnlari, shablonlar va uyga vazifalar. Uyga vazifa javobini tegishli papkaning «Vazifa topshirish» bo'limiga yuklang."],
  ['Baholash', 'sertifikat, certificate', "Sertifikat olish uchun umumiy o'zlashtirish kamida 60% bo'lishi kerak. «Sertifikat» bo'limida u avtomatik beriladi va unda tekshirish kodi bo'ladi."],
  ['Baholash', 'oraliq nazorat', "Oraliq nazorat — Elementar, Adaptive va Neyrotarmoq kurslaridagi progressingiz ichidagi eng yuqori foiz."],
  ['Baholash', 'joriy nazorat', "Joriy nazorat — o'qituvchi baholagan amaliy va mustaqil topshiriqlaringiz baholarining o'rtachasi (0–100)."],
  ['Baholash', 'yakuniy nazorat', "Yakuniy nazorat — Test markazidagi tugallangan imtihonlaringiz natijalarining o'rtachasi."],
  ['Baholash', "umumiy ball, o'zlashtirish, formula", "Umumiy o'zlashtirish = ((Oraliq + Joriy) / 2) × 50% + Yakuniy × 50%."],
  ['Yordam', 'parol, password', "Parolni o'zgartirish: Profil → Xavfsizlik bo'limi. Parolni unutgan bo'lsangiz, administratorga murojaat qiling."],

  // --- Pedagogika atamalari ---
  ['Pedagogika', 'pedagogika', "Pedagogika — shaxsni tarbiyalash, o'qitish va rivojlantirish qonuniyatlarini o'rganuvchi fan. Atama yunoncha «paidagogos» — «bola yetaklovchi» so'zidan olingan."],
  ['Pedagogika', 'tarbiya', "Tarbiya — shaxsning ma'naviy-axloqiy fazilatlari, dunyoqarashi va xulqini maqsadli shakllantirish jarayoni. Yo'nalishlari: aqliy, axloqiy, mehnat, jismoniy, estetik, ekologik, huquqiy tarbiya."],
  ['Pedagogika', "ta'lim", "Ta'lim — o'qituvchi va o'quvchining bilim, ko'nikma va malakalarni egallashga yo'naltirilgan hamkorlikdagi faoliyati. U ta'limiy, tarbiyaviy va rivojlantiruvchi funksiyalarni bajaradi."],
  ['Pedagogika', 'didaktika', "Didaktika — ta'lim nazariyasi: ta'limning maqsadi, mazmuni, metodlari, vositalari va shakllarini o'rganadi. Klassik asos — Ya.A. Komenskiyning «Buyuk didaktika» asari."],
  ['Pedagogika', 'didaktik tamoyillar, tamoyil', "Asosiy didaktik tamoyillar: ilmiylik, tizimlilik va izchillik, ko'rgazmalilik, onglilik va faollik, tushunarlilik, mustahkamlik, nazariya va amaliyot birligi."],
  ['Pedagogika', 'komenskiy', "Ya.A. Komenskiy — chex pedagogi, «Buyuk didaktika» muallifi. Sinf-dars tizimini nazariy asoslagan va ko'rgazmalilikni «didaktikaning oltin qoidasi» deb atagan."],
  ['Pedagogika', "dars turlari, dars", "Dars turlari: yangi bilim berish, mustahkamlash, takrorlash-umumlashtirish, nazorat va aralash (kombinatsiyalashgan) dars."],
  ['Pedagogika', "ta'lim metodlari, metod", "Ta'lim metodlari bilim manbaiga ko'ra og'zaki, ko'rgazmali va amaliy; bilish faolligiga ko'ra tushuntirish-illyustrativ, reproduktiv, muammoli bayon, evristik va tadqiqot metodlariga bo'linadi."],
  ['Pedagogika', 'tarbiya metodlari', "Tarbiya metodlari: ongni shakllantirish (suhbat, tushuntirish, ibrat), faoliyatni tashkil etish (mashq, odatlantirish, topshiriq), rag'batlantirish (musobaqa, rag'bat) va nazorat metodlari."],
  ['Pedagogika', 'avloniy', "Abdulla Avloniy — jadid ma'rifatparvari, «Turkiy Guliston yoxud axloq» (1913) asari muallifi. U tarbiyani millat taqdiri bilan bog'lagan."],
  ['Pedagogika', 'forobiy, ibn sino', "Abu Nasr Forobiy baxtga ilm va axloq orqali erishish g'oyasini ilgari surgan. Abu Ali ibn Sino bolani jamoada o'qitish, yosh va qiziqishlarini hisobga olish, osondan qiyinga borishni tavsiya etgan."],
  ['Pedagogik texnologiya', 'pedagogik texnologiya', "Pedagogik texnologiya — oldindan belgilangan natijaga kafolatli erishishni ta'minlovchi loyihalangan ta'lim jarayoni. Belgilari: konseptuallik, tizimlilik, boshqariluvchanlik, samaradorlik, takrorlanuvchanlik."],
  ['Pedagogik texnologiya', 'bloom, taksonomiya', "Bloom taksonomiyasi (1956, yangilangan varianti 2001): eslash → tushunish → qo'llash → tahlil → baholash → yaratish. O'quv maqsadlari o'lchanadigan fe'llar bilan yoziladi."],
  ['Pedagogik texnologiya', 'aqliy hujum, brainstorming', "Aqliy hujum (A. Osborn) — g'oyalarni tanqidsiz to'plash metodi. Qoidalar: tanqid taqiqlanadi, g'oyalar soni muhim, g'ayrioddiy fikrlar rag'batlanadi, baholash keyin."],
  ['Pedagogik texnologiya', 'klaster', "Klaster — markaziy tushunchadan unga bog'liq tushunchalar shoxlanib chiqadigan grafik metod. Bilimlarni tizimlashtirish va refleksiya uchun qulay."],
  ['Pedagogik texnologiya', 'keys, keys-stadi, case study', "Keys-stadi — real vaziyatni tahlil qilib yechim ishlab chiqishga asoslangan metod. Bosqichlar: tanishish, muammoni aniqlash, guruhda yechim, taqdimot, xulosa."],
  ['Pedagogik texnologiya', 'formativ, summativ, baholash turlari', "Formativ baholash jarayon davomida o'rganishni qo'llab-quvvatlaydi (fikr-mulohaza), summativ baholash bo'lim yoki kurs oxirida natijani qayd etadi (ball). Atamalarni M. Scriven (1967) kiritgan."],
  ['Pedagogik texnologiya', 'pedagogik mahorat', "Pedagogik mahorat (I.A. Zyazyun): kasbiy yo'nalganlik, kasbiy bilimlar, pedagogik qobiliyatlar va pedagogik texnika."],
  ['Pedagogik texnologiya', 'pedagogik takt', "Pedagogik takt — o'quvchiga ta'sir ko'rsatishda me'yor hissi: hurmat, adolat va talabchanlik uyg'unligi. Tanbeh yakkama-yakka, maqtov esa ommaviy berilgani ma'qul."],

  // --- Psixologiya atamalari ---
  ['Psixologiya', 'psixologiya', "Psixologiya — psixik hodisalar (jarayonlar, holatlar, xususiyatlar) va ularning qonuniyatlarini o'rganuvchi fan. Mustaqil fan sifatida 1879-yilda V. Vundt Leypsigda laboratoriya ochgan paytdan boshlab shakllangan."],
  ['Psixologiya', 'sezgi, idrok', "Sezgi — narsaning alohida xususiyatlarini aks ettirish; idrok — narsani yaxlit obraz sifatida aks ettirish. Idrok xususiyatlari: predmetlilik, yaxlitlik, konstantlik, anglanganlik, apperseptsiya."],
  ['Psixologiya', 'diqqat', "Diqqat — ongning obyektga yo'naltirilishi va jamlanishi. Turlari: ixtiyorsiz, ixtiyoriy, ixtiyoriydan keyingi. Xususiyatlari: hajm, konsentratsiya, barqarorlik, taqsimlanish, ko'chuvchanlik."],
  ['Psixologiya', 'xotira', "Xotira jarayonlari: esda olib qolish, saqlash, esga tushirish, unutish. Qisqa muddatli xotira hajmi 7 ± 2 birlik (J. Miller). Ebbingauz bo'yicha unutish dastlabki vaqtda eng tez kechadi."],
  ['Psixologiya', 'tafakkur', "Tafakkur — voqelikni umumlashgan va vositali aks ettirish. Operatsiyalari: analiz, sintez, taqqoslash, abstraksiya, umumlashtirish, konkretlashtirish. Turlari: ko'rgazmali-harakatli, ko'rgazmali-obrazli, so'z-mantiqiy."],
  ['Psixologiya', 'temperament, sangvinik, xolerik, flegmatik, melanxolik', "Temperament — psixik faoliyatning dinamik xususiyatlari. Tiplari: sangvinik (faol, moslashuvchan), xolerik (g'ayratli, tez qizuvchan), flegmatik (sokin, sabrli), melanxolik (ta'sirchan, nozik). Pavlov ularni nerv tizimi tiplari bilan bog'lagan."],
  ['Psixologiya', 'xarakter', "Xarakter — faoliyat va muloqotda shakllanadigan barqaror shaxsiy xususiyatlar majmui. U boshqalarga, mehnatga, narsalarga va o'ziga munosabatda namoyon bo'ladi."],
  ['Psixologiya', 'qobiliyat, layoqat', "Qobiliyat — faoliyatni muvaffaqiyatli bajarish shartlari bo'lgan individual xususiyatlar; uning tabiiy asosi — layoqat. H. Gardner ko'p intellektlar nazariyasini taklif qilgan."],
  ['Psixologiya', 'iroda, emotsiya, affekt', "Iroda — qiyinchiliklarni yengib, ongli maqsadga erishish qobiliyati. Emotsional holatlar: kayfiyat (uzoq, kuchsiz), affekt (kuchli, qisqa), stress, ehtiros."],
  ['Yosh psixologiyasi', 'vygotskiy, yaqin rivojlanish zonasi', "L.S. Vygotskiy: yaqin rivojlanish zonasi — bola mustaqil bajaradigan va kattalar yordamida bajara oladigan daraja orasidagi masofa. Ta'lim rivojlanishdan oldinda borishi kerak."],
  ['Yosh psixologiyasi', 'piaje, piaget', "J. Piaje bo'yicha kognitiv rivojlanish bosqichlari: sensomotor (0–2), operatsiyadan oldingi (2–7), konkret operatsiyalar (7–11), formal operatsiyalar (11+)."],
  ['Yosh psixologiyasi', 'erikson', "E. Erikson psixososial rivojlanishning 8 bosqichini ajratgan; masalan, o'smirlik — «identiklik yoki rollar chalkashligi», kichik maktab yoshi — «mehnatsevarlik yoki o'zini past his qilish»."],
  ['Yosh psixologiyasi', 'yetakchi faoliyat', "Yetakchi faoliyat (Elkonin): go'daklik — emotsional muloqot; ilk bolalik — predmetli faoliyat; maktabgacha — rolli o'yin; kichik maktab — o'quv faoliyati; o'smirlik — tengdoshlar bilan muloqot; ilk o'spirinlik — o'quv-kasbiy faoliyat."],
  ['Yosh psixologiyasi', "o'smirlik, o'smir", "O'smirlik (taxminan 11–15 yosh) — «kattalik hissi», mustaqillikka intilish, tengdoshlar fikrining ahamiyati ortishi bilan tavsiflanadi. Hamkorlik va mas'uliyatli topshiriqlar samarali."],
  ['Ijtimoiy psixologiya', 'muloqot', "Muloqotning uch tomoni (G.M. Andreyeva): kommunikativ (axborot almashinuvi), interaktiv (o'zaro ta'sir), perseptiv (bir-birini idrok etish)."],
  ['Ijtimoiy psixologiya', 'konflikt, nizo', "Konfliktda xulq strategiyalari (Tomas–Kilmenn): raqobat, moslashish, qochish, murosa, hamkorlik. Pedagogik vaziyatda ko'pincha hamkorlik eng konstruktiv yechim beradi."],
  ['Ijtimoiy psixologiya', 'liderlik, rahbarlik uslubi', "K. Levin rahbarlik uslublari: avtoritar (buyruq, nazorat), demokratik (maslahatlashish, mas'uliyatni taqsimlash), liberal (aralashmaslik)."],
  ['Ijtimoiy psixologiya', 'pigmalion', "Pigmalion effekti (R. Rozental) — o'qituvchi kutishlarining o'quvchi natijalariga ta'siri. Har bir o'quvchiga ijobiy kutish bilan qarash muhim."],
  ['Psixodiagnostika', 'psixodiagnostika, test sifati, validlik, ishonchlilik', "Psixodiagnostik test sifati mezonlari: validlik (aynan kerakli narsani o'lchash), ishonchlilik (natijalar barqarorligi), standartlashtirish va normalar."],
  ['Psixodiagnostika', 'iq, intellekt', "IQ — intellekt koeffitsiyenti. Zamonaviy testlarda o'rtacha 100, standart og'ish 15. Mashhur metodikalar: Veksler shkalalari, Raven matritsalari. Birinchi amaliy shkala — Bine va Simon (1905)."],
  ['Psixodiagnostika', 'sotsiometriya', "Sotsiometriya (J. Moreno) — guruhdagi shaxslararo tanlovlarni o'lchash metodi. Natijalar maxfiy saqlanadi va faqat jamoa bilan ishlashni rejalashtirishda ishlatiladi."],
  ['Psixodiagnostika', 'etika, konfidensiallik', "Psixodiagnostika etikasi: ixtiyoriylik va xabardor rozilik, konfidensiallik, zarar yetkazmaslik, kompetentlik va ilmiy asoslanganlik."],
  ['Psixologik maslahat', 'maslahat, rogers, empatiya', "K. Rogers bo'yicha samarali maslahat shartlari: empatiya, shartsiz ijobiy qabul va kongruentlik (samimiylik). Faol tinglash: ochiq savollar, perefraz, his-tuyg'ularni aks ettirish."],
  ['Psixologik maslahat', "stress, kasbiy kuyish, burnout", "Stress (G. Selye): xavotir → qarshilik → holdan toyish bosqichlari. Kasbiy kuyish (K. Maslach): emotsional holdan toyish, depersonalizatsiya, kasbiy yutuqlarning pasayishi. Profilaktika: dam olish, hamkasblar ko'magi, refleksiya."],
];

module.exports = { assignments, folders, bot };
