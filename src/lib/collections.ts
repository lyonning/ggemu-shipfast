import type { Locale } from '#/lib/ggemu'

// Curated landing-page collections (platforms + themes) for the
// /$locale/platform/$collectionId route. Platform collections filter the
// catalog by platform name; theme collections match by title/keywords in
// the server function (see getCollectionPageData in lib/ggemu.ts).

export type LocalizedText = Record<Locale, string>

export type CollectionDef = {
  id: string
  kind: 'platform' | 'theme'
  // For kind 'platform': the exact catalog platform name to filter by.
  platformName?: string
  // Theme collections that are game series also appear on the
  // /$locale/series index page.
  isSeries?: boolean
  title: LocalizedText
  intro: LocalizedText
}

export function platformSlug(platformName: string) {
  return platformName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function platformCollection(
  platformName: string,
  title: LocalizedText,
  intro: LocalizedText,
): CollectionDef {
  return {
    id: platformSlug(platformName),
    kind: 'platform',
    platformName,
    title,
    intro,
  }
}

export const PLATFORM_COLLECTIONS: Array<CollectionDef> = [
  platformCollection(
    'Arcade',
    {
      'zh-CN': '街机游戏',
      en: 'Arcade Games',
      ja: 'アーケードゲーム',
    },
    {
      'zh-CN': '拳皇、合金弹头、恐龙快打……当年塞满游戏厅的那些名字，全都在这里，打开就能玩。',
      en: 'The King of Fighters, Metal Slug, Cadillacs and Dinosaurs — the cabinets that packed the arcades, ready to play in your browser.',
      ja: 'ザ・キング・オブ・ファイターズ、メタルスラッグ、恐竜戦隊——ゲーセンを埋め尽くした名作たちが、ブラウザですぐ遊べます。',
    },
  ),
  platformCollection(
    'Famicom',
    {
      'zh-CN': '红白机 FC 游戏',
      en: 'Famicom / NES Games',
      ja: 'ファミコンゲーム',
    },
    {
      'zh-CN': '魂斗罗、超级马里奥、坦克大战——插卡带、吹一吹、按开始，那个暑假回来了。',
      en: 'Contra, Super Mario Bros., Battle City — blow on the cartridge, press start, and summer break is back.',
      ja: '魂斗羅、スーパーマリオ、バトルシティ——カセットを吹いてスタートボタンを押せば、あの夏休みが戻ってきます。',
    },
  ),
  platformCollection(
    'Super Famicom',
    {
      'zh-CN': '超级任天堂 SFC 游戏',
      en: 'Super Famicom / SNES Games',
      ja: 'スーパーファミコンゲーム',
    },
    {
      'zh-CN': '16 位黄金年代的主机经典：最终幻想、塞尔达、超级马里奥世界，一台超任装下整个童年。',
      en: 'The 16-bit golden age: Final Fantasy, Zelda, Super Mario World — a whole childhood on one console.',
      ja: '16ビット黄金時代の名作たち：ファイナルファンタジー、ゼルダ、スーパーマリオワールド。',
    },
  ),
  platformCollection(
    'Game Boy Advance',
    {
      'zh-CN': 'GBA 游戏',
      en: 'Game Boy Advance Games',
      ja: 'ゲームボーイアドバンス',
    },
    {
      'zh-CN': '宝可梦、火焰纹章、黄金太阳——书包里那台 GBA 上的游戏，现在手机上就能接着玩。',
      en: 'Pokémon, Fire Emblem, Golden Sun — the games from the GBA in your school bag, now on your phone.',
      ja: 'ポケモン、ファイアーエムブレム、黄金の太陽——ランドセルの中のGBAが、スマホでそのまま遊べます。',
    },
  ),
  platformCollection(
    'Game Boy',
    {
      'zh-CN': 'Game Boy 游戏',
      en: 'Game Boy Games',
      ja: 'ゲームボーイゲーム',
    },
    {
      'zh-CN': '绿屏、四节五号电池、一整个童年。俄罗斯方块和宝可梦的起点都在这里。',
      en: 'A green screen, four AA batteries and a whole childhood. Where Tetris and Pokémon began.',
      ja: '緑色の画面と単三電池4本で一つの時代。テトリスとポケモンの原点です。',
    },
  ),
  platformCollection(
    'Game Boy Color',
    {
      'zh-CN': 'GBC 游戏',
      en: 'Game Boy Color Games',
      ja: 'ゲームボーイカラー',
    },
    {
      'zh-CN': 'Game Boy 有了颜色：宝可梦金银、塞尔达不可思议的果实，彩色掌机的第一页。',
      en: 'Game Boy in color: Pokémon Gold & Silver and the Oracle Zelda games — the first page of color handhelds.',
      ja: 'カラーになったゲームボーイ：ポケモン金・銀、ゼルダの伝説 ふしぎの木の実。',
    },
  ),
  platformCollection(
    'Nintendo DS',
    {
      'zh-CN': 'NDS 游戏',
      en: 'Nintendo DS Games',
      ja: 'ニンテンドーDSゲーム',
    },
    {
      'zh-CN': '双屏加触控笔：新超级马里奥兄弟、宝可梦黑白、脑锻炼，NDS 的全盛时代。',
      en: 'Two screens and a stylus: New Super Mario Bros., Pokémon Black & White, Brain Age — the DS at its peak.',
      ja: '2画面とタッチペン：Newスーパーマリオブラザーズ、ポケモンブラック・ホワイト、脳トレ。',
    },
  ),
  platformCollection(
    'Nintendo 64',
    {
      'zh-CN': 'N64 游戏',
      en: 'Nintendo 64 Games',
      ja: 'NINTENDO 64 ゲーム',
    },
    {
      'zh-CN': '马里奥第一次变成立体的、塞尔达时之笛、007 黄金眼——3D 游戏的开场白。',
      en: 'Mario in 3D for the first time, Ocarina of Time, GoldenEye 007 — where 3D gaming began.',
      ja: '初めて3Dになったマリオ、時のオカリナ、ゴールデンアイ——3Dゲームの幕開け。',
    },
  ),
  platformCollection(
    'PlayStation 1',
    {
      'zh-CN': 'PS1 游戏',
      en: 'PlayStation 1 Games',
      ja: 'プレイステーション ゲーム',
    },
    {
      'zh-CN': '光盘转起来的声音就是信号：最终幻想7、生化危机、合金装备，PS 一代的经典全集。',
      en: 'The sound of a spinning disc was the signal: Final Fantasy VII, Resident Evil, Metal Gear Solid.',
      ja: 'ディスクが回る音が合図：ファイナルファンタジーVII、バイオハザード、メタルギアソリッド。',
    },
  ),
  platformCollection(
    'Genesis',
    {
      'zh-CN': '世嘉 MD 游戏',
      en: 'Sega Genesis / Mega Drive Games',
      ja: 'メガドライブ ゲーム',
    },
    {
      'zh-CN': '索尼克、怒之铁拳、梦幻模拟战——任天堂之外的另一种童年，速度与街机感拉满。',
      en: 'Sonic, Streets of Rage, Langrisser — the other childhood, all speed and arcade punch.',
      ja: 'ソニック、ベアナックル、ラングリッサー——もう一つの少年時代。',
    },
  ),
  platformCollection(
    'FLASH',
    {
      'zh-CN': 'Flash 小游戏',
      en: 'Flash Games',
      ja: 'Flash ゲーム',
    },
    {
      'zh-CN': '微机课上偷偷打开的那些网页小游戏，Flash 停更了，它们还在。',
      en: 'The little web games you sneaked into during computer class — Flash is gone, they are still here.',
      ja: 'パソコンの授業でこっそり開いたあのミニゲームたち。Flashは終わっても、彼らは残っています。',
    },
  ),
  platformCollection(
    'HTML5',
    {
      'zh-CN': 'HTML5 网页游戏',
      en: 'HTML5 Web Games',
      ja: 'HTML5 ブラウザゲーム',
    },
    {
      'zh-CN': '不用插件、不挑设备，现代浏览器直接跑的网页版经典：GTA 罪恶都市、红色警戒都在这一页。',
      en: 'No plugins, any device: modern web ports of the classics — GTA: Vice City, Red Alert and more.',
      ja: 'プラグイン不要、どの端末でも：GTAバイスシティやレッドアラートなど、名作のWeb移植版。',
    },
  ),
]

export const THEME_COLLECTIONS: Array<CollectionDef> = [
  {
    id: 'pokemon',
    kind: 'theme',
    isSeries: true,
    title: {
      'zh-CN': '宝可梦系列',
      en: 'Pokémon Series',
      ja: 'ポケモンシリーズ',
    },
    intro: {
      'zh-CN': '从红绿到绿宝石，再到玩家自制的改版和中文版——44 款宝可梦游戏一次集齐，接着当年的存档继续冒险。',
      en: 'From Red and Green to Emerald, plus fan-made hacks and translations — the full Pokémon shelf in one place.',
      ja: '赤・緑からエメラルド、ファンメイドの改造版まで——ポケモンの棚をひとまとめに。',
    },
  },
  {
    id: 'mario',
    kind: 'theme',
    isSeries: true,
    title: {
      'zh-CN': '马里奥系列',
      en: 'Mario Series',
      ja: 'マリオシリーズ',
    },
    intro: {
      'zh-CN': '水管工的全部冒险：从红白机的超级马里奥兄弟，到 GBA、N64 的 3D 世界，一页跳到底。',
      en: "The plumber's whole career: from Super Mario Bros. on the NES to the 3D worlds of the N64 and GBA.",
      ja: '配管工の冒険のすべて：ファミコンのスーパーマリオブラザーズから、N64・GBAの3Dワールドまで。',
    },
  },
  {
    id: 'kof',
    kind: 'theme',
    isSeries: true,
    title: {
      'zh-CN': '拳皇系列',
      en: 'The King of Fighters Series',
      ja: 'ザ・キング・オブ・ファイターズ',
    },
    intro: {
      'zh-CN': '94 到 2003，加上大蛇版、十周年版等改版——三对三组队格斗的完整年表，街机厅的擂台还开着。',
      en: "From '94 to 2003 plus the hack editions — the complete chronicle of 3-on-3 team fighting.",
      ja: '94から2003、そして改造版まで——3対3チームバトルの完全年表。',
    },
  },
  {
    id: 'mahjong',
    kind: 'theme',
    title: {
      'zh-CN': '麻将游戏',
      en: 'Mahjong Games',
      ja: '麻雀ゲーム',
    },
    intro: {
      'zh-CN': '街机麻将、日式麻雀、雀旅人……不用凑人，随时开一局。',
      en: 'Arcade mahjong, Japanese riichi, solo travelers — no need to gather four players, start a hand anytime.',
      ja: 'アーケード麻雀から本格リーチ麻雀まで。人数を集めなくても、いつでも一局。',
    },
  },
  {
    id: 'three-kingdoms',
    kind: 'theme',
    title: {
      'zh-CN': '三国题材',
      en: 'Three Kingdoms Games',
      ja: '三国志ゲーム',
    },
    intro: {
      'zh-CN': '吞食天地、三国战纪、三国群英传——从街机动作到策略经营，三国迷的一页书架。',
      en: 'Tenchi wo Kurau, Knights of Valour, Heroes of the Three Kingdoms — one shelf for Three Kingdoms fans.',
      ja: '天地を喰らう、三国戦記、三国群英伝——三国志ファンのための一棚。',
    },
  },
  {
    id: 'zelda',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '塞尔达传说系列', en: 'The Legend of Zelda Series', ja: 'ゼルダの伝説シリーズ' },
    intro: {
      'zh-CN': '从红白机的海拉鲁到时之笛、缩小帽——林克的每一次冒险都在这一页，三角力量集齐了。',
      en: 'From the NES Hyrule to Ocarina of Time and The Minish Cap — every one of Link’s adventures on one page.',
      ja: 'ファミコンのハイラルから時のオカリナ、ふしぎのぼうしまで——リンクの冒険をひとまとめに。',
    },
  },
  {
    id: 'sonic',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '索尼克系列', en: 'Sonic the Hedgehog Series', ja: 'ソニックシリーズ' },
    intro: {
      'zh-CN': '蓝色刺猬的速度传奇：MD 三部曲、GBA 的 Advance 系列，金环收集从未停下。',
      en: 'The blue blur at full speed: the Mega Drive trilogy, the GBA Advance games, and endless gold rings.',
      ja: '青いハリネズミの速度伝説：メガドライブ三部作からGBAのアドバンスシリーズまで。',
    },
  },
  {
    id: 'street-fighter',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '街头霸王系列', en: 'Street Fighter Series', ja: 'ストリートファイターシリーズ' },
    intro: {
      'zh-CN': '波动拳、升龙拳、旋风腿——格斗游戏的起点，街霸二代的各个版本一次打个够。',
      en: 'Hadouken, Shoryuken, Tatsumaki — where fighting games began, every Street Fighter II edition included.',
      ja: '波動拳、昇龍拳、竜巻旋風脚——格闘ゲームの原点、ストIIの各バージョンを一気に。',
    },
  },
  {
    id: 'metal-slug',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '合金弹头系列', en: 'Metal Slug Series', ja: 'メタルスラッグシリーズ' },
    intro: {
      'zh-CN': 'Heavy Machinegun! 从一代到 X、3 代，像素爆炸与俘虏的 Thank You 从未缺席。',
      en: 'Heavy Machinegun! From the first mission to X and 3 — pixel explosions and grateful POWs throughout.',
      ja: 'ヘビーマシンガン！初代からX、3まで、ピクセルの爆発と捕虜のサンキューが止まらない。',
    },
  },
  {
    id: 'contra',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '魂斗罗系列', en: 'Contra Series', ja: '魂斗羅シリーズ' },
    intro: {
      'zh-CN': '上上下下左右左右BA——三十条命的传说，红白机到街机的魂斗罗全集。',
      en: 'Up up down down left right left right B A — the 30-lives legend, from NES to arcade.',
      ja: '上上下下左右左右BA——30人コードの伝説、ファミコンからアーケードまで。',
    },
  },
  {
    id: 'castlevania',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '恶魔城系列', en: 'Castlevania Series', ja: '悪魔城ドラキュラシリーズ' },
    intro: {
      'zh-CN': '月下夜想曲、晓月圆舞曲、苍月十字架——贝尔蒙特一族与德古拉的百年恩怨。',
      en: 'Symphony of the Night, Aria of Sorrow, Dawn of Sorrow — the Belmonts versus Dracula, century after century.',
      ja: '月下の夜想曲、暁月の円舞曲、蒼月の十字架——ベルモンド一族とドラキュラの百年戦争。',
    },
  },
  {
    id: 'final-fantasy',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '最终幻想系列', en: 'Final Fantasy Series', ja: 'ファイナルファンタジーシリーズ' },
    intro: {
      'zh-CN': '从 FC 的像素水晶到 PS1 的 FF7、GBA 的战略版——每个世代的最终幻想都在这里。',
      en: 'From Famicom crystals to FFVII on PS1 and Tactics Advance on GBA — every generation of Final Fantasy.',
      ja: 'ファミコンのクリスタルからPS1のFFVII、GBAのタクティクスまで——全世代のFFがここに。',
    },
  },
  {
    id: 'mega-man',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '洛克人系列', en: 'Mega Man Series', ja: 'ロックマンシリーズ' },
    intro: {
      'zh-CN': '打败 Boss 夺取武器：经典洛克人、X 系列、EXE——蓝色机器人小子的全部远征。',
      en: 'Beat the boss, take the weapon: classic Mega Man, the X series and EXE — the blue bomber’s full campaign.',
      ja: 'ボスを倒して武器を奪え：クラシック、X、エグゼ——青いロボット少年の全遠征。',
    },
  },
  {
    id: 'kirby',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '星之卡比系列', en: 'Kirby Series', ja: '星のカービィシリーズ' },
    intro: {
      'zh-CN': '吸入、复制、漂浮——粉色圆球在梦之泉、镜之大迷宫和吱吱团里的治愈冒险。',
      en: 'Inhale, copy, float — the pink puffball’s cozy adventures through Dream Land and the Amazing Mirror.',
      ja: '吸い込んで、コピーして、ふわふわ——ピンクのまるい彼のほのぼの冒険。',
    },
  },
  {
    id: 'resident-evil',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '生化危机系列', en: 'Resident Evil Series', ja: 'バイオハザードシリーズ' },
    intro: {
      'zh-CN': '洋馆、浣熊市、追迹者——子弹永远不够用的生存恐怖，PS1 与 GBC 版本都在。',
      en: 'The mansion, Raccoon City, Nemesis — survival horror where ammo is never enough, PS1 and GBC included.',
      ja: '洋館、ラクーンシティ、ネメシス——弾がいつも足りないサバイバルホラー。',
    },
  },
  {
    id: 'gta',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '侠盗猎车手系列', en: 'Grand Theft Auto Series', ja: 'グランド・セフト・オート' },
    intro: {
      'zh-CN': '罪恶都市的霓虹、唐人街的街头、俯视角的初代——自由城的故事从这里开始。',
      en: 'Vice City neon, Chinatown streets and the top-down originals — the GTA story starts here.',
      ja: 'バイスシティのネオン、チャイナタウンの街角、見下ろし型の初代——GTAの物語はここから。',
    },
  },
  {
    id: 'dragon-quest',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '勇者斗恶龙系列', en: 'Dragon Quest Series', ja: 'ドラゴンクエストシリーズ' },
    intro: {
      'zh-CN': '史莱姆出现了！天空三部曲的五代、六代，鸟山明的画风与最正统的回合制冒险。',
      en: 'A slime draws near! Dragon Quest V and VI from the Zenithian trilogy, Toriyama art and classic turn-based quests.',
      ja: 'スライムがあらわれた！天空シリーズのVとVI、鳥山明の絵と王道ターン制冒険。',
    },
  },
  {
    id: 'bomberman',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '炸弹人系列', en: 'Bomberman Series', ja: 'ボンバーマンシリーズ' },
    intro: {
      'zh-CN': '放炸弹、躲爆炸、抢道具——一个人闯关热闹，四个人对战更热闹。',
      en: 'Drop bombs, dodge blasts, grab power-ups — fun solo, chaos with four players.',
      ja: '爆弾を置いて、爆風を避けて、アイテムを奪え——一人でも四人でも大騒ぎ。',
    },
  },
  {
    id: 'donkey-kong',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '大金刚系列', en: 'Donkey Kong Series', ja: 'ドンキーコングシリーズ' },
    intro: {
      'zh-CN': '从街机上扔木桶的金刚，到 SFC 的超级大金刚、N64 的 3D 猩猩世界。',
      en: 'From barrel-throwing arcade Kong to Donkey Kong Country and the N64’s 3D jungle.',
      ja: '樽を投げるアーケードのコングから、スーパードンキーコング、N64の3Dジャングルまで。',
    },
  },
  {
    id: 'metroid',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '银河战士系列', en: 'Metroid Series', ja: 'メトロイドシリーズ' },
    intro: {
      'zh-CN': '超级银河战士、零点任务、融合——萨姆斯在孤独星球上的探索与回溯。',
      en: 'Super Metroid, Zero Mission and Fusion — Samus exploring and backtracking through lonely planets.',
      ja: 'スーパーメトロイド、ゼロミッション、フュージョン——サムスの孤独な惑星探索。',
    },
  },
  {
    id: 'double-dragon',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '双截龙系列', en: 'Double Dragon Series', ja: 'ダブルドラゴンシリーズ' },
    intro: {
      'zh-CN': '李氏兄弟的街头清版传奇：一代到超级双截龙，旋风腿踢翻整个街区。',
      en: 'The Lee brothers’ belt-scrolling legend, from the original to Super Double Dragon.',
      ja: 'リー兄弟のベルトスクロール伝説。初代からスーパーダブルドラゴンまで。',
    },
  },
  {
    id: 'yu-gi-oh',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '游戏王系列', en: 'Yu-Gi-Oh! Series', ja: '遊戯王シリーズ' },
    intro: {
      'zh-CN': '我的回合，抽卡！真红眼黑龙、青眼白龙——GBA 与 PS1 上的决斗怪兽全集。',
      en: 'My turn, draw! Red-Eyes, Blue-Eyes and the full Duel Monsters shelf from GBA to PS1.',
      ja: '俺のターン、ドロー！真紅眼の黒竜、青眼の白龍——GBAとPS1のデュエルモンスターズ全集。',
    },
  },
  {
    id: 'naruto',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '火影忍者系列', en: 'Naruto Series', ja: 'NARUTO -ナルト- シリーズ' },
    intro: {
      'zh-CN': '螺旋丸与千鸟的对决：究极冲击、忍者议会，木叶忍者们的掌机与街机之战。',
      en: 'Rasengan versus Chidori — Ultimate Impact, Ninja Council and the Leaf Village’s handheld battles.',
      ja: '螺旋丸と千鳥の対決：ナルティメットインパクト、忍者議会、木ノ葉の忍たちの戦い。',
    },
  },
  {
    id: 'dragon-ball',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '龙珠系列', en: 'Dragon Ball Series', ja: 'ドラゴンボールシリーズ' },
    intro: {
      'zh-CN': '龟派气功！大冒险、超武道传、GT——集齐七颗龙珠，召唤神龙许愿。',
      en: 'Kamehameha! Advanced Adventure, Supersonic Warriors and GT — gather all seven Dragon Balls.',
      ja: 'かめはめ波！アドバンスアドベンチャー、超武道伝、GT——ドラゴンボールを7つ集めよう。',
    },
  },
  {
    id: 'ace-attorney',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '逆转裁判系列', en: 'Ace Attorney Series', ja: '逆転裁判シリーズ' },
    intro: {
      'zh-CN': '异议あり！成步堂龙一的法庭逆转剧，GBA 与 NDS 的证词攻防一次看个够。',
      en: 'Objection! Phoenix Wright’s courtroom turnabouts across GBA and Nintendo DS.',
      ja: '異議あり！成歩堂龍一の法廷逆転劇、GBAとNDSの証言攻防を一気に。',
    },
  },
  {
    id: 'metal-gear',
    kind: 'theme',
    isSeries: true,
    title: { 'zh-CN': '合金装备系列', en: 'Metal Gear Series', ja: 'メタルギアシリーズ' },
    intro: {
      'zh-CN': '潜入、躲避、纸箱——斯内克的影子摩西岛任务，PS1 的合金装备在此集结。',
      en: 'Sneak, hide, cardboard box — Snake’s Shadow Moses mission and the PS1 Metal Gear lineup.',
      ja: '潜入、回避、ダンボール——スネークのシャドー・モセス任務、PS1のメタルギア集結。',
    },
  },
]

export const SERIES_COLLECTIONS = THEME_COLLECTIONS.filter(
  (collection) => collection.isSeries,
)

export const FC_CARTRIDGES_ID = 'fc-cartridges'

export const FC_CARTRIDGES_COPY = {
  title: {
    'zh-CN': 'FC 卡带收藏',
    en: 'FC Cartridge Collection',
    ja: 'FCカセットコレクション',
  } satisfies LocalizedText,
  intro: {
    'zh-CN': '一张卡带一个编号，按发售年份排成一册收藏簿。点收藏把卡带收进你的柜子，点卡带直接开玩——就像小时候从抽屉里抽出那张黄卡。',
    en: 'One cartridge, one number, shelved by release year. Collect the carts into your cabinet and click any of them to play — like pulling the yellow cartridge from the drawer.',
    ja: '1本ごとに番号を付け、発売年順に並べたコレクション帳。集めて、クリックすればそのまま遊べます。',
  } satisfies LocalizedText,
}

export function getCollectionDef(id: string): CollectionDef | null {
  return (
    PLATFORM_COLLECTIONS.find((collection) => collection.id === id) ??
    THEME_COLLECTIONS.find((collection) => collection.id === id) ??
    null
  )
}
