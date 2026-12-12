'use strict';
/* Pedagogika yo'nalishidagi kurslar: Umumiy pedagogika (elementar), Pedagogik texnologiyalar va mahorat (adaptive) */
const q = (text, o1, o2, o3, o4, correct, explanation = '') => ({ text, options: [o1, o2, o3, o4], correct, explanation });

module.exports = [
  {
    mode: 'elementar',
    title: 'Umumiy pedagogika',
    level: 'beginner',
    description: "Pedagogika fanining predmeti, tarbiya nazariyasi va didaktika asoslari. Bo'lajak o'qituvchi uchun kasbiy poydevor: tushunchalar, tamoyillar, metodlar va dars tuzilmasi.",
    modules: [
      {
        title: 'Pedagogika fanining asoslari',
        elements: [
          {
            title: 'Pedagogika fani, predmeti va vazifalari',
            content: `<h2>Pedagogika nima?</h2>
<p><strong>Pedagogika</strong> — shaxsni tarbiyalash, o'qitish va rivojlantirish qonuniyatlarini o'rganuvchi fan. Atama yunoncha <em>paidagogos</em> so'zidan olingan: <em>pais</em> — bola, <em>ago</em> — yetaklayman, ya'ni «bola yetaklovchi».</p>
<h3>Asosiy tushunchalar</h3>
<ul><li><strong>Tarbiya</strong> — shaxsning ma'naviy-axloqiy fazilatlari va xulqini maqsadli shakllantirish.</li><li><strong>Ta'lim</strong> — bilim, ko'nikma va malakalarni egallashga yo'naltirilgan o'qituvchi va o'quvchining hamkorlikdagi faoliyati.</li><li><strong>Ma'lumot</strong> — ta'lim natijasida egallangan bilimlar tizimi.</li><li><strong>Rivojlanish</strong> — shaxsdagi miqdor va sifat o'zgarishlari jarayoni.</li></ul>
<h3>Fanning vazifalari</h3>
<p>Ta'lim-tarbiya qonuniyatlarini ochish, ta'lim mazmuni va metodlarini ishlab chiqish, ilg'or tajribani umumlashtirish hamda pedagogik jarayonni bashorat qilish.</p>`,
            questions: [q("«Pedagogika» atamasining asl ma'nosi qaysi?", "Bilim beruvchi", "Bola yetaklovchi", "Maktab ustozi", "Tarbiya fani", 2, "Yunoncha pais — bola, ago — yetaklayman.")],
          },
          {
            title: 'Pedagogika fanlari tizimi va tadqiqot metodlari',
            content: `<h2>Pedagogika fanlari tizimi</h2>
<p>Zamonaviy pedagogika ko'plab tarmoqlardan iborat: <strong>umumiy pedagogika</strong>, <strong>maktabgacha pedagogika</strong>, <strong>oliy ta'lim pedagogikasi</strong>, <strong>maxsus pedagogika</strong> (defektologiya), <strong>ijtimoiy pedagogika</strong>, <strong>pedagogika tarixi</strong>, <strong>xususiy metodikalar</strong>.</p>
<h3>Tadqiqot metodlari</h3>
<table><thead><tr><th>Metod</th><th>Mohiyati</th></tr></thead><tbody>
<tr><td>Pedagogik kuzatish</td><td>Jarayonni tabiiy sharoitda maqsadli kuzatish</td></tr>
<tr><td>Suhbat, anketa, intervyu</td><td>Ishtirokchilar fikrini o'rganish</td></tr>
<tr><td>Pedagogik eksperiment</td><td>Yangi metod samaradorligini tajriba va nazorat guruhlarida tekshirish</td></tr>
<tr><td>Hujjatlarni tahlil qilish</td><td>O'quvchi ishlari, jurnallar, dasturlarni o'rganish</td></tr>
<tr><td>Statistik metodlar</td><td>Natijalarni miqdoriy qayta ishlash</td></tr></tbody></table>`,
            questions: [q("Yangi metod samaradorligi tajriba va nazorat guruhlarida tekshiriladigan metod qaysi?", "Kuzatish", "Anketa", "Pedagogik eksperiment", "Hujjatlar tahlili", 3)],
          },
          {
            title: 'Sharq mutafakkirlarining pedagogik qarashlari',
            content: `<h2>Ma'rifat an'analari</h2>
<p>O'rta Osiyo allomalari ta'lim-tarbiya haqida boy meros qoldirgan.</p>
<ul>
<li><strong>Abu Nasr Forobiy</strong> — «Fozil odamlar shahri» asarida baxtga ilm va axloq orqali erishish g'oyasini ilgari surgan; ta'lim va tarbiyani farqlagan.</li>
<li><strong>Abu Ali ibn Sino</strong> — bolani jamoada o'qitish, uning yoshi va qiziqishini hisobga olish, ta'limni osondan qiyinga borish zarurligini ta'kidlagan.</li>
<li><strong>Yusuf Xos Hojib</strong> — «Qutadg'u bilig» asarida bilim va odob uyg'unligini ulug'lagan.</li>
<li><strong>Abdulla Avloniy</strong> — «Turkiy Guliston yoxud axloq» (1913) asarida tarbiyani millat taqdiri bilan bog'lagan.</li></ul>
<blockquote>«Tarbiya biz uchun yo hayot — yo mamot, yo najot — yo halokat, yo saodat — yo falokat masalasidir.» — Abdulla Avloniy</blockquote>`,
            questions: [q("«Turkiy Guliston yoxud axloq» asari muallifi kim?", "Abu Nasr Forobiy", "Abdulla Avloniy", "Yusuf Xos Hojib", "Abu Ali ibn Sino", 2)],
          },
        ],
      },
      {
        title: 'Tarbiya nazariyasi',
        elements: [
          {
            title: 'Tarbiya: maqsadi, mazmuni va tamoyillari',
            content: `<h2>Tarbiya jarayoni</h2>
<p>Tarbiyaning maqsadi — <strong>barkamol, mustaqil fikrlaydigan, ma'naviy yetuk shaxsni</strong> shakllantirish. Tarbiya uzoq davom etadigan, ko'p omilli va ikki tomonlama jarayondir.</p>
<h3>Tarbiya yo'nalishlari</h3>
<ul><li>Aqliy va ma'naviy-axloqiy tarbiya</li><li>Mehnat va iqtisodiy tarbiya</li><li>Jismoniy va estetik tarbiya</li><li>Ekologik va huquqiy tarbiya</li></ul>
<h3>Tamoyillar</h3>
<p>Maqsadga yo'naltirilganlik, hayot bilan bog'liqlik, shaxsga hurmat va talabchanlikning uyg'unligi, yosh va individual xususiyatlarni hisobga olish, tarbiyaviy ta'sirlarning birligi.</p>`,
            questions: [q("Qaysi tamoyil tarbiyada o'quvchiga hurmat va unga qo'yiladigan talabning uyg'unligini bildiradi?", "Ko'rgazmalilik", "Shaxsga hurmat va talabchanlik birligi", "Ilmiylik", "Tizimlilik", 2)],
          },
          {
            title: 'Tarbiya metodlari',
            content: `<h2>Tarbiya metodlari guruhlari</h2>
<ol>
<li><strong>Ongni shakllantirish metodlari</strong> — suhbat, tushuntirish, ma'ruza, munozara, ibrat (namuna).</li>
<li><strong>Faoliyatni tashkil etish va xulq tajribasini shakllantirish</strong> — mashq, odatlantirish, topshiriq, tarbiyaviy vaziyatlar.</li>
<li><strong>Rag'batlantirish metodlari</strong> — musobaqa, rag'bat, jazo (pedagogik ehtiyotkorlik bilan).</li>
<li><strong>Nazorat va o'z-o'zini nazorat</strong> — kuzatish, tahlil, o'z-o'zini baholash.</li></ol>
<p>Metod tanlash maqsad, o'quvchining yoshi, jamoa holati va pedagogning mahoratiga bog'liq. <strong>Shaxsiy namuna</strong> eng ta'sirchan vositalardan biri hisoblanadi.</p>`,
            questions: [q("Suhbat, tushuntirish va munozara qaysi tarbiya metodlari guruhiga kiradi?", "Rag'batlantirish", "Ongni shakllantirish", "Nazorat", "Faoliyatni tashkil etish", 2)],
          },
          {
            title: 'Oila, maktab va mahalla hamkorligi',
            content: `<h2>Tarbiya subyektlari hamkorligi</h2>
<p>Bola shaxsi oila, ta'lim muassasasi va jamoatchilik ta'sirida shakllanadi. Bu ta'sirlar bir-biriga mos bo'lmasa, tarbiya samarasi pasayadi.</p>
<h3>Hamkorlik shakllari</h3>
<ul><li>Ota-onalar majlislari va individual maslahatlar</li><li>Ochiq darslar, birgalikdagi tadbirlar</li><li>Pedagogik ma'rifat: ota-onalar uchun treninglar</li><li>Mahalla bilan profilaktik ishlar</li></ul>
<p>Sinf rahbari bu hamkorlikning koordinatori hisoblanadi: u oilani o'rganadi, muammolarni erta aniqlaydi va yagona talablar tizimini shakllantiradi.</p>`,
            questions: [q("Maktab va oila hamkorligida koordinator vazifasini kim bajaradi?", "Maktab direktori", "Sinf rahbari", "Psixolog", "Mahalla raisi", 2)],
          },
        ],
      },
      {
        title: 'Didaktika asoslari',
        elements: [
          {
            title: 'Didaktika va ta\'lim jarayoni',
            content: `<h2>Didaktika — ta'lim nazariyasi</h2>
<p><strong>Didaktika</strong> (yunon. <em>didaktikos</em> — o'rgatuvchi) ta'limning maqsadi, mazmuni, metodlari, vositalari va shakllarini o'rganadi. Ya.A. Komenskiyning «Buyuk didaktika» asari bu fanning klassik asosi hisoblanadi.</p>
<h3>Ta'lim jarayonining funksiyalari</h3>
<ul><li><strong>Ta'limiy</strong> — bilim, ko'nikma, malaka berish</li><li><strong>Tarbiyaviy</strong> — dunyoqarash va axloqiy sifatlarni shakllantirish</li><li><strong>Rivojlantiruvchi</strong> — tafakkur, xotira, nutq, ijodkorlikni o'stirish</li></ul>
<p>Ta'lim jarayoni ikki tomonlama: o'qituvchining <em>o'qitish</em> faoliyati va o'quvchining <em>o'qish</em> (o'rganish) faoliyati.</p>`,
            questions: [q("«Buyuk didaktika» asari muallifi kim?", "J.J. Russo", "Ya.A. Komenskiy", "I.G. Pestalotsi", "K.D. Ushinskiy", 2)],
          },
          {
            title: 'Didaktik tamoyillar',
            content: `<h2>Ta'limning asosiy tamoyillari</h2>
<table><thead><tr><th>Tamoyil</th><th>Talabi</th></tr></thead><tbody>
<tr><td>Ilmiylik</td><td>Mazmun fanning zamonaviy yutuqlariga mos bo'lishi</td></tr>
<tr><td>Tizimlilik va izchillik</td><td>Bilimlar mantiqiy ketma-ketlikda berilishi</td></tr>
<tr><td>Ko'rgazmalilik</td><td>Sezgi organlari orqali idrok etishga tayanish</td></tr>
<tr><td>Onglilik va faollik</td><td>O'quvchi bilimni tushunib, faol egallashi</td></tr>
<tr><td>Tushunarlilik</td><td>Yosh va tayyorgarlik darajasiga moslik</td></tr>
<tr><td>Mustahkamlik</td><td>Bilimlarning uzoq saqlanishi va qo'llanishi</td></tr>
<tr><td>Nazariya va amaliyot birligi</td><td>Bilimlarni hayotda qo'llay olish</td></tr></tbody></table>
<p>Komenskiy ko'rgazmalilikni «didaktikaning oltin qoidasi» deb atagan.</p>`,
            questions: [q("Komenskiy qaysi tamoyilni «didaktikaning oltin qoidasi» deb atagan?", "Mustahkamlik", "Ilmiylik", "Ko'rgazmalilik", "Tizimlilik", 3)],
          },
          {
            title: 'Ta\'lim metodlari va shakllari',
            content: `<h2>Ta'lim metodlari</h2>
<p><strong>Metod</strong> — maqsadga erishish yo'li. Manbaga ko'ra metodlar uch guruhga bo'linadi:</p>
<ul><li><strong>Og'zaki</strong>: hikoya, tushuntirish, ma'ruza, suhbat</li><li><strong>Ko'rgazmali</strong>: namoyish, illyustratsiya, video</li><li><strong>Amaliy</strong>: mashq, laboratoriya, amaliy ish</li></ul>
<p>Bilish faolligi darajasiga ko'ra: tushuntirish-illyustrativ, reproduktiv, muammoli bayon, qisman izlanish (evristik) va tadqiqot metodlari.</p>
<h3>Ta'lim shakllari</h3>
<p>Sinf-dars tizimi, ma'ruza, seminar, amaliy mashg'ulot, laboratoriya, ekskursiya, mustaqil ta'lim, masofaviy ta'lim, individual ta'lim.</p>`,
            questions: [q("Evristik (qisman izlanish) metodi qaysi tasnifga kiradi?", "Bilim manbaiga ko'ra", "Bilish faolligi darajasiga ko'ra", "Ta'lim shakliga ko'ra", "Baholash turiga ko'ra", 2)],
          },
          {
            title: 'Dars — ta\'limning asosiy shakli',
            content: `<h2>Dars tuzilmasi va turlari</h2>
<p>Sinf-dars tizimini Ya.A. Komenskiy nazariy asoslab bergan. Dars — vaqt bilan chegaralangan, doimiy tarkibli o'quvchilar bilan o'tkaziladigan ta'lim shakli.</p>
<h3>Dars turlari</h3>
<ul><li>Yangi bilim berish darsi</li><li>Bilimlarni mustahkamlash darsi</li><li>Takrorlash-umumlashtirish darsi</li><li>Nazorat darsi</li><li>Aralash (kombinatsiyalashgan) dars</li></ul>
<h3>Aralash dars bosqichlari</h3>
<ol><li>Tashkiliy qism</li><li>Uy vazifasini tekshirish</li><li>Yangi mavzuni bayon qilish</li><li>Mustahkamlash</li><li>Baholash va uy vazifasi</li></ol>`,
            questions: [q("Bir darsda bir nechta didaktik maqsad (tekshirish, yangi mavzu, mustahkamlash) amalga oshirilsa, bu qanday dars?", "Nazorat darsi", "Aralash (kombinatsiyalashgan) dars", "Takrorlash darsi", "Ekskursiya", 2)],
          },
        ],
      },
    ],
  },

  {
    mode: 'adaptive',
    title: 'Pedagogik texnologiyalar va pedagogik mahorat',
    level: 'intermediate',
    description: "Ta'lim maqsadlarini loyihalash, interfaol metodlar va pedagogik mahorat sirlari. Har bir bosqich oldingisini o'zlashtirgandan so'ng ochiladi.",
    modules: [
      {
        title: '1-bosqich: Pedagogik texnologiya asoslari',
        elements: [
          {
            title: 'Pedagogik texnologiya tushunchasi',
            content: `<h2>Texnologik yondashuv</h2>
<p><strong>Pedagogik texnologiya</strong> — oldindan belgilangan natijaga kafolatli erishishni ta'minlovchi, aniq loyihalangan ta'lim jarayoni.</p>
<h3>Belgilari</h3>
<ul><li><strong>Konseptuallik</strong> — ilmiy g'oyaga tayanish</li><li><strong>Tizimlilik</strong> — barcha qismlarning o'zaro bog'liqligi</li><li><strong>Boshqariluvchanlik</strong> — maqsad, rejalashtirish, diagnostika va tuzatish</li><li><strong>Samaradorlik</strong> — natijaga optimal sarf bilan erishish</li><li><strong>Takrorlanuvchanlik</strong> — boshqa pedagoglar ham qo'llay olishi</li></ul>
<p>An'anaviy darsdan farqi: markazda o'qituvchining bayoni emas, o'quvchining faol o'quv faoliyati va o'lchanadigan natija turadi.</p>`,
            questions: [q("Pedagogik texnologiyani boshqa o'qituvchi ham qo'llab, shunday natija olishi qaysi belgisi?", "Konseptuallik", "Takrorlanuvchanlik", "Ilmiylik", "Ko'rgazmalilik", 2)],
          },
          {
            title: 'Bloom taksonomiyasi va o\'quv maqsadlari',
            content: `<h2>O'quv maqsadlari ierarxiyasi</h2>
<p>B. Bloom va hamkasblari 1956-yilda bilish sohasidagi maqsadlar taksonomiyasini taklif qilgan. 2001-yilda L. Anderson va D. Krathwohl uni yangilagan:</p>
<ol><li><strong>Eslash</strong> — atamani aytib berish</li><li><strong>Tushunish</strong> — o'z so'zi bilan tushuntirish</li><li><strong>Qo'llash</strong> — yangi vaziyatda ishlatish</li><li><strong>Tahlil</strong> — qismlarga ajratish, bog'liqlikni ko'rish</li><li><strong>Baholash</strong> — mezon asosida asoslangan xulosa</li><li><strong>Yaratish</strong> — yangi mahsulot ishlab chiqish</li></ol>
<p>Maqsad o'lchanadigan fe'l bilan yoziladi: «talaba ... ni <em>taqqoslay oladi</em>», «... ni <em>loyihalay oladi</em>».</p>`,
            questions: [q("Bloomning yangilangan (2001) taksonomiyasidagi eng yuqori daraja qaysi?", "Baholash", "Tahlil", "Yaratish", "Qo'llash", 3)],
          },
          {
            title: 'Dars loyihasi: texnologik xarita',
            content: `<h2>Darsni loyihalash</h2>
<p><strong>Texnologik xarita</strong> — dars jarayonini bosqichma-bosqich, o'qituvchi va o'quvchi faoliyati kesimida tasvirlovchi hujjat.</p>
<table><thead><tr><th>Bosqich</th><th>O'qituvchi</th><th>O'quvchi</th></tr></thead><tbody>
<tr><td>Kirish (5 daq)</td><td>Maqsad va baholash mezonlarini e'lon qiladi</td><td>Tinglaydi, savol beradi</td></tr>
<tr><td>Asosiy (30 daq)</td><td>Topshiriqni tashkil etadi, yo'naltiradi</td><td>Guruhda ishlaydi, taqdimot qiladi</td></tr>
<tr><td>Yakuniy (10 daq)</td><td>Umumlashtiradi, refleksiya o'tkazadi</td><td>O'zini baholaydi</td></tr></tbody></table>
<p>Loyiha tarkibi: mavzu, maqsad va kutilayotgan natijalar, metod va vositalar, vaqt taqsimoti, baholash usuli.</p>`,
            questions: [q("Texnologik xaritada dars jarayoni qanday kesimda tasvirlanadi?", "Faqat o'qituvchi faoliyati", "O'qituvchi va o'quvchi faoliyati bosqichma-bosqich", "Faqat baholash mezonlari", "Faqat vaqt jadvali", 2)],
          },
        ],
      },
      {
        title: '2-bosqich: Interfaol metodlar',
        elements: [
          {
            title: 'Aqliy hujum va klaster',
            content: `<h2>G'oyalarni yuzaga chiqarish</h2>
<h3>Aqliy hujum (brainstorming)</h3>
<p>A. Osborn taklif qilgan metod. Qoidalar: <strong>tanqid taqiqlanadi</strong>, g'oyalar soni sifatdan muhim, g'ayrioddiy fikrlar rag'batlanadi, g'oyalar birlashtiriladi. Baholash faqat keyingi bosqichda.</p>
<h3>Klaster</h3>
<p>Markazga tayanch tushuncha yoziladi, undan unga bog'liq tushunchalar shoxlanib chiqadi. Klaster bilimlarni tizimlashtirish va o'zaro bog'liqliklarni ko'rishga yordam beradi.</p>
<blockquote>Maslahat: klasterni dars boshida (bor bilimni aniqlash) va oxirida (yangi bilim bilan to'ldirish) ishlatish refleksiya uchun samarali.</blockquote>`,
            questions: [q("Aqliy hujumning birinchi bosqichida nima taqiqlanadi?", "Ko'p g'oya aytish", "G'oyalarni tanqid qilish", "G'oyalarni yozib borish", "G'ayrioddiy fikrlar", 2)],
          },
          {
            title: 'Keys-stadi metodi',
            content: `<h2>Real vaziyatlar orqali o'qitish</h2>
<p><strong>Keys-stadi</strong> (case study) — hayotiy yoki kasbiy vaziyatni tahlil qilib, yechim ishlab chiqishga asoslangan metod. Garvard biznes maktabida keng rivojlangan.</p>
<h3>Ish bosqichlari</h3>
<ol><li>Keys bilan tanishish (individual)</li><li>Muammoni aniqlash</li><li>Kichik guruhlarda yechim variantlarini ishlab chiqish</li><li>Taqdimot va himoya</li><li>Muqobil yechimlarni baholash, xulosa</li></ol>
<p>Pedagogik keys namunasi: «8-sinf o'quvchisi darslarda faolligini birdan yo'qotdi, ota-onasi bilan aloqa yo'q. Sinf rahbari sifatida nima qilasiz?»</p>`,
            questions: [q("Keys-stadi metodining asosiy mohiyati nima?", "Ma'ruzani yozib olish", "Real vaziyatni tahlil qilib yechim ishlab chiqish", "Test yechish", "Matnni yodlash", 2)],
          },
          {
            title: 'Hamkorlikda o\'qitish',
            content: `<h2>Kichik guruhlarda ishlash</h2>
<p>Hamkorlikda o'qitishda har bir ishtirokchi nafaqat o'zi, balki guruhdoshlari muvaffaqiyati uchun ham javobgar bo'ladi.</p>
<h3>Samarali guruh ishining shartlari</h3>
<ul><li><strong>Ijobiy o'zaro bog'liqlik</strong> — umumiy maqsad</li><li><strong>Shaxsiy javobgarlik</strong> — har kimning roli aniq</li><li><strong>Yuzma-yuz hamkorlik</strong></li><li>Muloqot ko'nikmalari va guruh refleksiyasi</li></ul>
<h3>«Zigzag» (Jigsaw) usuli</h3>
<p>Mavzu qismlarga bo'linadi, har bir a'zo o'z qismini «ekspert guruhi»da o'rganadi, so'ng asosiy guruhga qaytib, uni boshqalarga o'rgatadi.</p>`,
            questions: [q("«Zigzag» usulida o'quvchi o'z qismini qayerda chuqur o'rganadi?", "Uyda yakka", "Ekspert guruhida", "O'qituvchi bilan alohida", "Kutubxonada", 2)],
          },
          {
            title: 'Muammoli ta\'lim',
            content: `<h2>Muammoli vaziyat yaratish</h2>
<p><strong>Muammoli ta'lim</strong>da bilim tayyor holda berilmaydi: o'qituvchi ziddiyatli vaziyat yaratadi, o'quvchi esa uni hal qilish orqali yangi bilimga keladi.</p>
<h3>Bosqichlar</h3>
<ol><li>Muammoli vaziyat yaratish</li><li>Muammoni ifodalash</li><li>Faraz (gipoteza) ilgari surish</li><li>Farazni tekshirish</li><li>Xulosa va qo'llash</li></ol>
<p>Muammoli vaziyat usullari: qarama-qarshi faktlarni taqdim etish, kutilmagan natija ko'rsatish, mavjud bilim yetmaydigan topshiriq berish.</p>`,
            questions: [q("Muammoli ta'limda o'quvchi yangi bilimga qanday keladi?", "Tayyor ta'rifni yodlab", "Muammoli vaziyatni hal qilish orqali", "Faqat tinglash orqali", "Test yechib", 2)],
          },
        ],
      },
      {
        title: '3-bosqich: Pedagogik mahorat va baholash',
        elements: [
          {
            title: 'Pedagogik mahorat tarkibi',
            content: `<h2>Mahorat komponentlari</h2>
<p>I.A. Zyazyun pedagogik mahoratni to'rt tarkibiy qismdan iborat tizim sifatida ko'rgan:</p>
<ol><li><strong>Kasbiy yo'nalganlik</strong> — qadriyatlar, kasbga qiziqish</li><li><strong>Kasbiy bilimlar</strong> — fan, pedagogika va psixologiya bilimlari</li><li><strong>Pedagogik qobiliyatlar</strong> — kommunikativ, didaktik, tashkilotchilik, perseptiv</li><li><strong>Pedagogik texnika</strong> — nutq, mimika, o'zini boshqarish</li></ol>
<p>Mahorat tug'ma emas: u refleksiya, ustoz-shogird tajribasi va doimiy o'z ustida ishlash orqali shakllanadi.</p>`,
            questions: [q("Nutq, mimika va o'z holatini boshqarish pedagogik mahoratning qaysi komponentiga kiradi?", "Kasbiy yo'nalganlik", "Pedagogik texnika", "Kasbiy bilimlar", "Pedagogik qobiliyat", 2)],
          },
          {
            title: 'Pedagogik takt va nutq madaniyati',
            content: `<h2>Pedagogik takt</h2>
<p><strong>Pedagogik takt</strong> — o'quvchiga ta'sir ko'rsatishda me'yor hissi: vaziyatni to'g'ri baholash, hurmat, adolat va talabchanlikni uyg'unlashtirish.</p>
<ul><li>O'quvchining qadr-qimmatini kamsitmaslik</li><li>Tanbehni yakkama-yakka, maqtovni ommaviy berish</li><li>Hissiyotlarni boshqarish, xotirjam ohang</li></ul>
<h3>O'qituvchi nutqiga talablar</h3>
<p>To'g'rilik, aniqlik, ifodalilik, mantiqiylik, sof talaffuz, o'rtacha temp va pauzalardan o'rinli foydalanish.</p>`,
            questions: [q("Pedagogik taktga ko'ra tanbeh qanday berilgani ma'qul?", "Butun sinf oldida", "Yakkama-yakka", "Ota-onalar majlisida", "Yozma e'lon orqali", 2)],
          },
          {
            title: 'Baholash: formativ va summativ',
            content: `<h2>Baholash turlari</h2>
<table><thead><tr><th></th><th>Formativ</th><th>Summativ</th></tr></thead><tbody>
<tr><td>Maqsadi</td><td>O'rganishni qo'llab-quvvatlash</td><td>Natijani qayd etish</td></tr>
<tr><td>Vaqti</td><td>Jarayon davomida</td><td>Bo'lim yoki kurs oxirida</td></tr>
<tr><td>Natijasi</td><td>Fikr-mulohaza, tuzatish</td><td>Ball, baho</td></tr></tbody></table>
<p>Bu atamalarni M. Scriven (1967) kiritgan. Formativ baholash usullari: «chiqish kartochkasi», o'z-o'zini va o'zaro baholash, rubrikalar, «svetofor».</p>
<p>Ushbu platformada ham joriy nazorat (topshiriqlar), oraliq (modullar) va yakuniy (testlar) nazorat birgalikda ishlatiladi.</p>`,
            questions: [q("Jarayon davomida o'rganishni qo'llab-quvvatlash maqsadida o'tkaziladigan baholash qaysi?", "Summativ", "Formativ", "Yakuniy attestatsiya", "Reyting", 2)],
          },
        ],
      },
    ],
  },
];
