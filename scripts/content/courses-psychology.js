'use strict';
/* Psixologiya yo'nalishidagi kurslar: Umumiy psixologiya (elementar), Yosh davrlari psixologiyasi (adaptive) */
const q = (text, o1, o2, o3, o4, correct, explanation = '') => ({ text, options: [o1, o2, o3, o4], correct, explanation });

module.exports = [
  {
    mode: 'elementar',
    title: 'Umumiy psixologiya',
    level: 'beginner',
    description: "Psixikaning tabiati, bilish jarayonlari (sezgi, idrok, diqqat, xotira, tafakkur) hamda shaxsning individual xususiyatlari: temperament, xarakter va qobiliyat.",
    modules: [
      {
        title: 'Psixologiya fani',
        elements: [
          {
            title: 'Psixologiya fanining predmeti va tarixi',
            content: `<h2>Psixologiya nimani o'rganadi?</h2>
<p><strong>Psixologiya</strong> (yunon. <em>psyche</em> — ruh, <em>logos</em> — ta'limot) psixik hodisalar, ularning paydo bo'lishi, rivojlanishi va namoyon bo'lish qonuniyatlarini o'rganadi.</p>
<h3>Psixik hodisalar</h3>
<ul><li><strong>Psixik jarayonlar</strong> — sezgi, idrok, diqqat, xotira, tafakkur, nutq, emotsiya, iroda</li><li><strong>Psixik holatlar</strong> — charchoq, ilhom, xavotir, stress</li><li><strong>Psixik xususiyatlar</strong> — temperament, xarakter, qobiliyat</li></ul>
<h3>Mustaqil fan sifatida</h3>
<p>1879-yilda V. Vundt Leypsigda birinchi eksperimental psixologiya laboratoriyasini ochgan — bu sana psixologiyaning mustaqil fan sifatida shakllanishi deb qabul qilinadi.</p>`,
            questions: [q("Birinchi eksperimental psixologiya laboratoriyasi qachon va kim tomonidan ochilgan?", "1879-yil, V. Vundt", "1905-yil, A. Bine", "1890-yil, U. Jeyms", "1913-yil, J. Uotson", 1)],
          },
          {
            title: 'Psixologiya metodlari',
            content: `<h2>Asosiy tadqiqot metodlari</h2>
<ul><li><strong>Kuzatish</strong> — xulq-atvorni tabiiy sharoitda qayd etish (ochiq, yashirin, ishtirokli).</li><li><strong>Eksperiment</strong> — laboratoriya yoki tabiiy; tadqiqotchi o'zgaruvchilarni boshqaradi.</li><li><strong>So'rov</strong> — suhbat, intervyu, anketa.</li><li><strong>Test</strong> — standartlashtirilgan topshiriqlar orqali o'lchash.</li><li><strong>Faoliyat mahsulini tahlil qilish</strong> — rasmlar, insholar, kundaliklar.</li></ul>
<p>Tabiiy eksperimentni A.F. Lazurskiy taklif qilgan: u o'quvchilarning odatdagi faoliyati sharoitida o'tkaziladi va sun'iylik ta'sirini kamaytiradi.</p>`,
            questions: [q("O'quvchilarning odatdagi faoliyati sharoitida o'tkaziladigan eksperiment qanday ataladi?", "Laboratoriya eksperimenti", "Tabiiy eksperiment", "Proyektiv test", "Anketa", 2)],
          },
          {
            title: 'Faoliyat va ong',
            content: `<h2>Faoliyat</h2>
<p><strong>Faoliyat</strong> — insonning ongli maqsad bilan boshqariladigan faolligi. A.N. Leontev nazariyasiga ko'ra uning tuzilmasi: <em>faoliyat — motiv</em>, <em>harakat — maqsad</em>, <em>operatsiya — sharoit</em>.</p>
<h3>Faoliyat turlari</h3>
<p>O'yin, o'qish (o'quv faoliyati) va mehnat — inson hayotidagi asosiy faoliyat turlari.</p>
<h3>Ong</h3>
<p><strong>Ong</strong> — voqelikni aks ettirishning oliy, faqat insonga xos shakli. U til va nutq bilan uzviy bog'liq. Ong bilan bir qatorda ongsiz jarayonlar (avtomatlashgan harakatlar, intuitsiya) ham xulqqa ta'sir qiladi.</p>`,
            questions: [q("A.N. Leontev bo'yicha harakat nimaga mos keladi?", "Motivga", "Maqsadga", "Sharoitga", "Ehtiyojga", 2)],
          },
        ],
      },
      {
        title: 'Bilish jarayonlari',
        elements: [
          {
            title: 'Sezgi va idrok',
            content: `<h2>Sezgi</h2>
<p><strong>Sezgi</strong> — narsa va hodisalarning alohida xususiyatlarini (rang, tovush, harorat) sezgi organlariga bevosita ta'siri orqali aks ettirish.</p>
<h3>Idrok (perseptsiya)</h3>
<p><strong>Idrok</strong> — narsa va hodisalarni yaxlit holda aks ettirish. Sezgidan farqi: bir butun obraz hosil bo'ladi.</p>
<ul><li><strong>Predmetlilik</strong> — obraz real narsaga taalluqli</li><li><strong>Yaxlitlik</strong> — qismlar butun sifatida idrok etiladi</li><li><strong>Konstantlik</strong> — sharoit o'zgarsa ham narsa hajmi, rangi doimiy idrok etiladi</li><li><strong>Anglanganlik</strong> — obraz tushunchaga bog'lanadi</li><li><strong>Apperseptsiya</strong> — idrokning oldingi tajribaga bog'liqligi</li></ul>`,
            questions: [q("Uzoqdagi odamni kichrayib ketgandek emas, odatdagi bo'yida idrok etishimiz idrokning qaysi xususiyati?", "Predmetlilik", "Konstantlik", "Apperseptsiya", "Selektivlik", 2)],
          },
          {
            title: 'Diqqat',
            content: `<h2>Diqqat va uning turlari</h2>
<p><strong>Diqqat</strong> — ongning muayyan obyektga yo'naltirilishi va jamlanishi.</p>
<ul><li><strong>Ixtiyorsiz</strong> — kuchli, yangi, kutilmagan qo'zg'ovchilar tufayli</li><li><strong>Ixtiyoriy</strong> — ongli maqsad va iroda kuchi bilan</li><li><strong>Ixtiyoriydan keyingi</strong> — faoliyatga qiziqish ortgach, zo'riqishsiz saqlanadigan diqqat</li></ul>
<h3>Diqqat xususiyatlari</h3>
<p>Hajm, konsentratsiya (jamlanganlik), barqarorlik, taqsimlanish va ko'chuvchanlik.</p>
<blockquote>Pedagogik xulosa: darsda faoliyat turlarini almashtirib turish ixtiyoriy diqqat charchoqqa uchrashining oldini oladi.</blockquote>`,
            questions: [q("Avval kuch bilan boshlangan, keyin qiziqish tufayli zo'riqishsiz saqlanadigan diqqat qaysi?", "Ixtiyorsiz", "Ixtiyoriy", "Ixtiyoriydan keyingi", "Taqsimlangan", 3)],
          },
          {
            title: 'Xotira',
            content: `<h2>Xotira jarayonlari</h2>
<p>Esda olib qolish, saqlash, esga tushirish (tanish va qayta esga tushirish) va unutish.</p>
<h3>Xotira turlari</h3>
<ul><li>Faoliyat shakliga ko'ra: harakat, emotsional, obrazli, so'z-mantiqiy</li><li>Saqlash muddatiga ko'ra: sensor, qisqa muddatli, operativ, uzoq muddatli</li></ul>
<p>Qisqa muddatli xotira hajmi o'rtacha <strong>7 ± 2</strong> birlikka teng (J. Miller, 1956).</p>
<h3>Unutish egri chizig'i</h3>
<p>G. Ebbingauz (1885) unutish yodlangandan keyingi dastlabki vaqtda eng tez kechishini aniqlagan. Shu sababli takrorlashni yodlagandan keyin tezroq va oraliqlar bilan tashkil etish samarali.</p>`,
            questions: [q("J. Miller bo'yicha qisqa muddatli xotira hajmi qancha?", "3 ± 1", "7 ± 2", "12 ± 3", "20 birlik", 2)],
          },
          {
            title: 'Tafakkur va nutq',
            content: `<h2>Tafakkur</h2>
<p><strong>Tafakkur</strong> — voqelikni umumlashgan va vositali aks ettirish, narsalar orasidagi muhim bog'lanishlarni ochish jarayoni.</p>
<h3>Tafakkur operatsiyalari</h3>
<p>Analiz, sintez, taqqoslash, abstraksiya, umumlashtirish, konkretlashtirish, tasniflash.</p>
<h3>Tafakkur turlari</h3>
<ul><li>Ko'rgazmali-harakatli</li><li>Ko'rgazmali-obrazli</li><li>So'z-mantiqiy (abstrakt)</li></ul>
<p>Bu turlar ontogenezda shu ketma-ketlikda rivojlanadi. <strong>Nutq</strong> — tafakkurning quroli: fikr so'z orqali shakllanadi va ifodalanadi. Ichki nutq rejalashtirish va o'z-o'zini boshqarishda muhim.</p>`,
            questions: [q("Narsalarning umumiy belgilarini ajratib, ularni birlashtirish qaysi tafakkur operatsiyasi?", "Analiz", "Umumlashtirish", "Konkretlashtirish", "Taqqoslash", 2)],
          },
        ],
      },
      {
        title: 'Shaxs psixologiyasi',
        elements: [
          {
            title: 'Hissiyotlar va iroda',
            content: `<h2>Emotsional jarayonlar</h2>
<p>Hissiyotlar — insonning voqelikka va o'ziga munosabatini kechinma shaklida aks ettirishi.</p>
<ul><li><strong>Kayfiyat</strong> — uzoq davom etadigan, kuchsiz emotsional holat</li><li><strong>Affekt</strong> — kuchli, qisqa muddatli, portlovchi kechinma</li><li><strong>Stress</strong> — kuchli zo'riqish holati</li><li><strong>Ehtiros</strong> — barqaror, kuchli his</li></ul>
<h3>Iroda</h3>
<p><strong>Iroda</strong> — qiyinchiliklarni yengib, ongli maqsadga erishish uchun xulqni boshqarish qobiliyati. Iroda sifatlari: maqsadga intiluvchanlik, qat'iyat, mustaqillik, o'zini tuta bilish, sabr-toqat.</p>`,
            questions: [q("Kuchli, qisqa muddatli, portlovchi emotsional kechinma qanday ataladi?", "Kayfiyat", "Affekt", "Ehtiros", "Hissiy ton", 2)],
          },
          {
            title: 'Temperament',
            content: `<h2>Temperament tiplari</h2>
<p><strong>Temperament</strong> — psixik faoliyatning dinamik (tezlik, kuch, ritm) xususiyatlari. Tiplar nomlari Gippokrat va Galen ta'limotidan kelib chiqqan; I.P. Pavlov ularni oliy nerv faoliyati tiplari bilan bog'lagan.</p>
<table><thead><tr><th>Tip</th><th>Nerv tizimi (Pavlov)</th><th>Xususiyatlar</th></tr></thead><tbody>
<tr><td>Sangvinik</td><td>Kuchli, muvozanatli, harakatchan</td><td>Faol, xushchaqchaq, tez moslashuvchan</td></tr>
<tr><td>Xolerik</td><td>Kuchli, muvozanatsiz</td><td>Tez qizib ketuvchan, g'ayratli</td></tr>
<tr><td>Flegmatik</td><td>Kuchli, muvozanatli, inert</td><td>Sokin, sabrli, sekin</td></tr>
<tr><td>Melanxolik</td><td>Kuchsiz</td><td>Ta'sirchan, nozik, tez charchaydi</td></tr></tbody></table>
<p>Temperament «yaxshi» yoki «yomon» bo'lmaydi — pedagog uning kuchli tomonlariga tayanadi.</p>`,
            questions: [q("Pavlov bo'yicha kuchli, muvozanatli, ammo inert nerv tizimi qaysi temperamentga mos?", "Sangvinik", "Xolerik", "Flegmatik", "Melanxolik", 3)],
          },
          {
            title: 'Xarakter va qobiliyat',
            content: `<h2>Xarakter</h2>
<p><strong>Xarakter</strong> — shaxsning faoliyat va muloqotda shakllanadigan barqaror individual xususiyatlari majmui. Temperamentdan farqli o'laroq, u hayot davomida tarbiya ta'sirida shakllanadi.</p>
<p>Xarakter belgilari munosabatlar tizimida namoyon bo'ladi: boshqalarga, mehnatga, narsalarga va o'ziga munosabat.</p>
<h3>Qobiliyat</h3>
<p><strong>Qobiliyat</strong> — faoliyatni muvaffaqiyatli bajarish shartlari bo'lgan individual xususiyatlar. Uning tabiiy asosi — <strong>layoqat</strong> (nishablar).</p>
<p>Daraja: qobiliyat → iste'dod → talant → genial. H. Gardner (1983) ko'p intellektlar nazariyasini taklif qilgan: lingvistik, mantiqiy-matematik, fazoviy, musiqiy, tana-kinestetik, interpersonal, intrapersonal va boshqalar.</p>`,
            questions: [q("Qobiliyatning tug'ma tabiiy asosi nima deb ataladi?", "Iste'dod", "Layoqat", "Xarakter", "Temperament", 2)],
          },
        ],
      },
    ],
  },

  {
    mode: 'adaptive',
    title: 'Yosh davrlari psixologiyasi',
    level: 'intermediate',
    description: "Inson psixik rivojlanishining qonuniyatlari va asosiy nazariyalari (Piaje, Vygotskiy, Erikson), go'daklikdan kattalikkacha bo'lgan davrlar. Bosqichlar ketma-ket ochiladi.",
    modules: [
      {
        title: '1-bosqich: Rivojlanish nazariyalari',
        elements: [
          {
            title: 'Psixik rivojlanish qonuniyatlari',
            content: `<h2>Rivojlanish qonuniyatlari</h2>
<ul><li><strong>Notekislik</strong> — psixik funksiyalar turli sur'atda rivojlanadi</li><li><strong>Sensitiv davrlar</strong> — muayyan funksiya rivojlanishi uchun eng qulay davrlar (masalan, ilk bolalikda nutq)</li><li><strong>Bosqichlilik</strong> — barqaror davrlar va krizislarning almashinuvi</li><li><strong>Integratsiya</strong> — psixik jarayonlar tobora bir butun tizimga birlashadi</li></ul>
<h3>Rivojlanish omillari</h3>
<p>Irsiyat, muhit va shaxsning o'z faolligi. Ularning o'zaro ta'siri haqidagi bahs psixologiyada «nature vs nurture» deb ataladi; zamonaviy qarash — omillarning o'zaro ta'sirini e'tirof etish.</p>`,
            questions: [q("Muayyan psixik funksiya rivojlanishi uchun eng qulay davr qanday ataladi?", "Krizis davri", "Sensitiv davr", "Latent davr", "Regressiya", 2)],
          },
          {
            title: 'J. Piaje: kognitiv rivojlanish bosqichlari',
            content: `<h2>Jan Piaje nazariyasi</h2>
<p>Shveytsariyalik olim intellekt rivojlanishini bola atrof-muhitga faol moslashuvi sifatida ko'rgan: <strong>assimilyatsiya</strong> (yangi tajribani mavjud sxemaga kiritish) va <strong>akkomodatsiya</strong> (sxemani o'zgartirish).</p>
<table><thead><tr><th>Bosqich</th><th>Yosh</th><th>Asosiy yutuq</th></tr></thead><tbody>
<tr><td>Sensomotor</td><td>0–2</td><td>Obyekt doimiyligi</td></tr>
<tr><td>Operatsiyadan oldingi</td><td>2–7</td><td>Ramziy fikrlash; egotsentrizm</td></tr>
<tr><td>Konkret operatsiyalar</td><td>7–11</td><td>Saqlanish tushunchasi, mantiqiy amallar</td></tr>
<tr><td>Formal operatsiyalar</td><td>11+</td><td>Abstrakt va gipotetik fikrlash</td></tr></tbody></table>`,
            questions: [
              q("Piaje bo'yicha «saqlanish» tushunchasi qaysi bosqichda shakllanadi?", "Sensomotor", "Operatsiyadan oldingi", "Konkret operatsiyalar", "Formal operatsiyalar", 3),
              q("Yangi tajribani mavjud sxemaga kiritish Piaje bo'yicha nima deyiladi?", "Akkomodatsiya", "Assimilyatsiya", "Ekvilibratsiya", "Interiorizatsiya", 2),
            ],
          },
          {
            title: 'L.S. Vygotskiy: yaqin rivojlanish zonasi',
            content: `<h2>Madaniy-tarixiy nazariya</h2>
<p>L.S. Vygotskiy oliy psixik funksiyalar ijtimoiy muloqotda, belgilar (avvalo til) vositasida shakllanishini ko'rsatgan. Tashqi faoliyat ichki rejaga o'tadi — <strong>interiorizatsiya</strong>.</p>
<h3>Yaqin rivojlanish zonasi</h3>
<p>Bola <em>mustaqil</em> bajara oladigan daraja bilan kattalar yoki tengdoshlar <em>yordamida</em> bajara oladigan daraja orasidagi masofa.</p>
<blockquote>«Bola bugun hamkorlikda bajara oladigan narsani ertaga mustaqil bajara oladi» — ta'lim rivojlanishdan oldinda borishi kerak.</blockquote>
<p>Bu g'oyadan keyinchalik «skaffolding» (bosqichma-bosqich yordam berib, uni asta kamaytirish) tushunchasi kelib chiqqan.</p>`,
            questions: [q("Yaqin rivojlanish zonasi nima?", "Bola mustaqil bajaradigan ishlar", "Mustaqil va yordam bilan bajariladigan daraja orasidagi masofa", "Bolaning yosh krizisi", "Tengdoshlar guruhi", 2)],
          },
          {
            title: 'E. Erikson: psixososial rivojlanish',
            content: `<h2>Sakkiz bosqich</h2>
<p>E. Erikson har bir hayot davrini hal qilinishi kerak bo'lgan psixososial ziddiyat bilan tavsiflagan:</p>
<ol><li>Ishonch — ishonchsizlik (go'daklik)</li><li>Mustaqillik — uyat, shubha (ilk bolalik)</li><li>Tashabbus — aybdorlik hissi (maktabgacha)</li><li>Mehnatsevarlik — o'zini past his qilish (kichik maktab yoshi)</li><li>Identiklik — rollar chalkashligi (o'smirlik)</li><li>Yaqinlik — yolg'izlik (ilk kattalik)</li><li>Generativlik — turg'unlik (o'rta yosh)</li><li>Yaxlitlik — umidsizlik (keksalik)</li></ol>
<p>O'smirlikdagi <strong>identiklik</strong> («Men kimman?») muammosi o'qituvchi uchun ayniqsa muhim.</p>`,
            questions: [q("Erikson bo'yicha o'smirlik davrining asosiy ziddiyati qaysi?", "Ishonch — ishonchsizlik", "Identiklik — rollar chalkashligi", "Yaqinlik — yolg'izlik", "Tashabbus — aybdorlik", 2)],
          },
        ],
      },
      {
        title: '2-bosqich: Bolalik davrlari',
        elements: [
          {
            title: 'Go\'daklik va ilk bolalik',
            content: `<h2>Hayotning dastlabki yillari</h2>
<p><strong>Go'daklik (0–1 yosh)</strong>da yetakchi faoliyat — kattalar bilan bevosita emotsional muloqot. «Jonlanish kompleksi» paydo bo'ladi, kattalarga bog'lanish (attachment) shakllanadi.</p>
<p><strong>Ilk bolalik (1–3 yosh)</strong>da yetakchi faoliyat — predmetli-manipulyativ faoliyat. Yurish, faol nutq, ko'rgazmali-harakatli tafakkur rivojlanadi.</p>
<h3>3 yosh krizisi</h3>
<p>«Men o'zim!» — qaysarlik, negativizm, mustaqillikka intilish. Bu mustaqillik ehtiyojining tabiiy ifodasi bo'lib, kattalar tanlov imkonini berib, aniq chegaralar qo'yishi tavsiya etiladi.</p>`,
            questions: [q("Ilk bolalik (1–3 yosh) davrida yetakchi faoliyat qaysi?", "Rolli o'yin", "Predmetli-manipulyativ faoliyat", "O'quv faoliyati", "Emotsional muloqot", 2)],
          },
          {
            title: 'Maktabgacha yosh',
            content: `<h2>O'yin davri (3–7 yosh)</h2>
<p>Yetakchi faoliyat — <strong>syujetli-rolli o'yin</strong>. O'yinda bola kattalar munosabatlarini modellashtiradi, qoidaga bo'ysunishni, o'z xulqini boshqarishni o'rganadi.</p>
<h3>Asosiy yutuqlar</h3>
<ul><li>Ko'rgazmali-obrazli tafakkur, xayolning jadal rivojlanishi</li><li>Ixtiyoriy xulq elementlari</li><li>Motivlar bo'ysunishi (ierarxiyasi)</li><li>Maktabga psixologik tayyorlik: intellektual, motivatsion, irodaviy, ijtimoiy</li></ul>
<h3>7 yosh krizisi</h3>
<p>Bolalarcha bevositalikning yo'qolishi, yangi ijtimoiy rol — o'quvchi bo'lishga intilish.</p>`,
            questions: [q("Maktabgacha yoshdagi yetakchi faoliyat qaysi?", "O'quv faoliyati", "Syujetli-rolli o'yin", "Mehnat", "Tengdoshlar bilan intim muloqot", 2)],
          },
          {
            title: 'Kichik maktab yoshi',
            content: `<h2>O'quv faoliyati davri (7–11 yosh)</h2>
<p>Yetakchi faoliyat — <strong>o'quv faoliyati</strong>. O'qituvchi bola uchun eng nufuzli shaxsga aylanadi.</p>
<h3>Psixologik yangi hosilalar</h3>
<ul><li>Ixtiyoriylik — diqqat va xulqni ongli boshqarish</li><li>Ichki harakatlar rejasi</li><li>Refleksiya — o'z harakatlarini tahlil qilish</li><li>So'z-mantiqiy tafakkurning shakllanishi</li></ul>
<p>Erikson bo'yicha bu davrda <strong>mehnatsevarlik</strong> shakllanadi yoki muvaffaqiyatsizliklar tufayli o'zini past his qilish paydo bo'ladi. Shuning uchun muvaffaqiyat vaziyatlarini yaratish va ijobiy baholash juda muhim.</p>`,
            questions: [q("Kichik maktab yoshida qaysi psixologik yangi hosila shakllanadi?", "Identiklik", "Ixtiyoriylik va refleksiya", "Jonlanish kompleksi", "Generativlik", 2)],
          },
        ],
      },
      {
        title: '3-bosqich: O\'smirlik va kattalik',
        elements: [
          {
            title: 'O\'smirlik davri',
            content: `<h2>O'tish davri (taxminan 11–15 yosh)</h2>
<p>Jadal jismoniy va jinsiy yetilish, «kattalik hissi» paydo bo'lishi bilan tavsiflanadi. D.B. Elkonin bo'yicha yetakchi faoliyat — <strong>tengdoshlar bilan intim-shaxsiy muloqot</strong>.</p>
<h3>Xususiyatlar</h3>
<ul><li>Emotsional beqarorlik, o'z-o'zini anglashning kuchayishi</li><li>Mustaqillikka intilish va kattalar nazoratiga qarshilik</li><li>Tengdoshlar fikrining ahamiyati ortishi</li><li>Abstrakt fikrlash (Piajening formal operatsiyalar bosqichi)</li></ul>
<blockquote>Pedagogik xulosa: buyruq emas — hamkorlik, ishonch va mas'uliyatli topshiriqlar berish samaraliroq.</blockquote>`,
            questions: [q("Elkonin bo'yicha o'smirlik davrida yetakchi faoliyat qaysi?", "O'quv faoliyati", "Tengdoshlar bilan intim-shaxsiy muloqot", "Rolli o'yin", "Kasbiy faoliyat", 2)],
          },
          {
            title: 'Ilk o\'spirinlik va kasb tanlash',
            content: `<h2>Ilk o'spirinlik (taxminan 15–18 yosh)</h2>
<p>Yetakchi faoliyat — <strong>o'quv-kasbiy faoliyat</strong>. Asosiy vazifa — kelajakka yo'naltirilganlik, hayotiy rejalar va kasbiy o'zini belgilash.</p>
<h3>Kasb tanlash omillari</h3>
<ul><li>Qiziqish va qobiliyatlar</li><li>Qadriyatlar va hayotiy maqsadlar</li><li>Oila va tengdoshlar ta'siri</li><li>Mehnat bozori haqidagi xabardorlik</li></ul>
<p>E.A. Klimov kasblarni mehnat predmetiga ko'ra besh turga ajratgan: «odam — tabiat», «odam — texnika», «odam — odam», «odam — belgilar tizimi», «odam — badiiy obraz». Pedagog kasbi <strong>«odam — odam»</strong> turiga kiradi.</p>`,
            questions: [q("Klimov tasnifida o'qituvchilik kasbi qaysi turga kiradi?", "Odam — texnika", "Odam — odam", "Odam — belgilar tizimi", "Odam — tabiat", 2)],
          },
          {
            title: 'Kattalik va keksalik davrlari',
            content: `<h2>Kattalikda rivojlanish</h2>
<p>Rivojlanish bolalik bilan tugamaydi. Kattalik davrida kasbiy mahorat, oilaviy rollar va ijtimoiy mas'uliyat yetakchi o'rin tutadi.</p>
<ul><li><strong>Ilk kattalik</strong> — yaqin munosabatlar, kasbda o'zini tasdiqlash</li><li><strong>O'rta yosh</strong> — generativlik: keyingi avlodga g'amxo'rlik, ustozlik; «o'rta yosh krizisi» mumkin</li><li><strong>Keksalik</strong> — hayotni sarhisob qilish; donolik, yaxlitlik yoki umidsizlik</li></ul>
<p>Zamonaviy yondashuv — <strong>umr bo'yi ta'lim</strong> (lifelong learning): kattalar ta'limida tajribaga tayanish, amaliy yo'naltirilganlik va mustaqillik muhim (andragogika tamoyillari).</p>`,
            questions: [q("Kattalar ta'limi nazariyasi qanday ataladi?", "Pedologiya", "Andragogika", "Defektologiya", "Gerontologiya", 2)],
          },
        ],
      },
    ],
  },
];
