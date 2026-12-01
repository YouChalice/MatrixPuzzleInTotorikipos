/*:ja
 * @target MZ
 * @plugindesc SceneMatrixPuzzle
 * @author YouChalice
 * @================== command =====================
 * @command StartPuzzle
 * @text パズル開始
 * @desc マトリックスパズルの画面を開きます。
 *
 * @command CheckAnswer
 * @text 答え合わせ
 * @desc パズル画面が開いているとき、答え合わせをします。
 * 正解済みのときは次の問題に進みます。
 *
 * @command ResetMarks
 * @text リセット
 * @desc パズル画面が開いているとき、○×を全部消します。
 * @================================================
 *
 * @============ この長さに合わせるとヘルプではみ出ない =============
 * @help
 * マトリックスパズル「三姉妹のプチ旅行」の画面。
 * PuzzleData.js と MatrixPuzzleCore.js より後に読み込むこと。
 *
 * 背景はマップの遠景（parallaxes の MPT）をそのまま使う。
 * このシーンを開いた時点のマップ画面が背景になるので、
 * 背景画像の読み込みはコード側では行わない。
 * ボタンとルール文言の配置はイベント／ピクチャ側で行い、
 * 挙動はプラグインコマンド（答え合わせ／リセット）から呼ぶ。
 *
 * 必要な画像（img/pictures/ に置く）：
 *   O / X … ○と×のマーク
 *
 * 座標の定数は背景画像（MPT.png）から実測した値。
 * 操作：マスをクリックで 空→×→○→空 とサイクル。
 */
"use strict";

//-----------------------------------------------------------------------------
// Scene_MatrixPuzzle
//-----------------------------------------------------------------------------
function Scene_MatrixPuzzle() {
    this.initialize(...arguments);
}

Scene_MatrixPuzzle.prototype = Object.create(Scene_Base.prototype);
Scene_MatrixPuzzle.prototype.constructor = Scene_MatrixPuzzle;

Scene_MatrixPuzzle.prototype.initialize = function () {
    Scene_Base.prototype.initialize.call(this);
};

// 実測した座標（背景 MPT.png 基準）
const MP_TABLE_X = 546;     // 表の左上（見出し込み）
const MP_TABLE_Y = 80;
const MP_HEADER_W = 134;    // 見出し列の幅
const MP_HEADER_H = 65;     // 見出し行の高さ
const MP_CELL_W = 95;
const MP_CELL_H = 60;
const MP_BUBBLE_X = 198;        // 吹き出しの文字の左端
const MP_BUBBLE_Y = [84, 308, 532]; // 吹き出しの文字の上端（3人分）
const MP_BUBBLE_W = 280;
const MP_HINT_FONT_SIZE = 20;
const MP_HINT_LINE_HEIGHT = 22;
const MP_HINT_INDENT = 20;      // 行頭の「・」の分だけ本文を下げる
const MP_HEADER_FONT_SIZE = 16;
const MP_TEXT_COLOR = "#1a1a1a";
const MP_OUTLINE_COLOR = "#ffffff";
const MP_RESULT_W = 520;
const MP_RESULT_FONT_SIZE = 40;   // 結果ウィンドウの文言の大きさ（派手なくらい大きく）
const MP_RESULT_MESSAGE_H = 56;   // 結果ウィンドウの文言の行の高さ
const MP_MENU_RECT = { x: 1226, y: 2, w: 52, h: 54 }; // ハンバーガーアイコンの当たり判定（実測）
// ボタンの当たり判定だけの透明な領域（見た目はイベント／ピクチャ側で配置する）。
// 配置したボタンの位置に合わせて数値を書き換えること。
const MP_BUTTON_RECTS = [
    { id: "check", x: 718, y: 610, w: 186, h: 84 },
    { id: "reset", x: 920, y: 610, w: 156, h: 84 },
];

Scene_MatrixPuzzle.prototype.create = function () {
    Scene_Base.prototype.create.call(this);
    this.createBackground();
    this.createHeaderLayer();
    this.createHintLayer();
    this.createMarkLayer();
    this.createHighlight();
    this.createDimLayer();
    this.createWindowLayer();
    this.createResultWindow();
    this.createMenuWindows();
    this.newPuzzle();
};

Scene_MatrixPuzzle.prototype.createBackground = function () {
    // マップの遠景（MPT）が設定されたマップ画面を、そのまま背景にする
    this._backgroundSprite = new Sprite(SceneManager.backgroundBitmap());
    this.addChild(this._backgroundSprite);
};

// 文字用ビットマップの共通設定（黒字＋白の縁取り）
Scene_MatrixPuzzle.prototype.setupTextBitmap = function (bitmap) {
    bitmap.fontFace = $gameSystem.mainFontFace();
    bitmap.textColor = MP_TEXT_COLOR;
    bitmap.outlineColor = MP_OUTLINE_COLOR;
    bitmap.outlineWidth = 3;
};

// 見出し（人物・属性A・属性Bの名前）を描くレイヤー
Scene_MatrixPuzzle.prototype.createHeaderLayer = function () {
    this._headerSprite = new Sprite(new Bitmap(Graphics.width, Graphics.height));
    this.setupTextBitmap(this._headerSprite.bitmap);
    this.addChild(this._headerSprite);
};

// ヒント文を描くレイヤー
Scene_MatrixPuzzle.prototype.createHintLayer = function () {
    this._hintSprite = new Sprite(new Bitmap(Graphics.width, Graphics.height));
    this.setupTextBitmap(this._hintSprite.bitmap);
    this.addChild(this._hintSprite);
};

// ○×マークのレイヤー（画像は先に読み込んで、読み終わったら再描画する）
Scene_MatrixPuzzle.prototype.createMarkLayer = function () {
    this._bitmapO = ImageManager.loadPicture("Fill/O");
    this._bitmapX = ImageManager.loadPicture("Fill/X");
    const onLoad = () => {
        if (this._bitmapO.isError() || this._bitmapX.isError()) {
            console.warn("SceneMatrixPuzzle: O.png / X.png が img/pictures に見つかりません");
        }
        this.refreshMarks();
    };
    this._bitmapO.addLoadListener(onLoad);
    this._bitmapX.addLoadListener(onLoad);

    this._markContainer = new Sprite();
    this.addChild(this._markContainer);
    this._markSprites = [];
    for (let block = 0; block < 3; block++) {
        this._markSprites.push([]);
        for (let i = 0; i < 9; i++) {
            const sprite = new Sprite();
            sprite.anchor.set(0.5, 0.5);
            sprite.visible = false;
            this._markContainer.addChild(sprite);
            this._markSprites[block].push(sprite);
        }
    }
};

// マウスを乗せたマスのハイライト
Scene_MatrixPuzzle.prototype.createHighlight = function () {
    const bitmap = new Bitmap(MP_CELL_W, MP_CELL_H);
    bitmap.fillRect(0, 0, MP_CELL_W, MP_CELL_H, "rgba(255, 255, 255, 0.45)");
    this._highlightSprite = new Sprite(bitmap);
    this._highlightSprite.visible = false;
    this.addChild(this._highlightSprite);
};

// 結果表示（画面中央の通常ウィンドウ。システム画像の枠が付く）
Scene_MatrixPuzzle.prototype.createResultWindow = function () {
    const rect = new Rectangle(0, 0, MP_RESULT_W, 100);
    this._resultWindow = new Window_MatrixResult(rect);
    this.addWindow(this._resultWindow);
};

Scene_MatrixPuzzle.prototype.showResultWindow = function (message, commandNames, handlers, cols) {
    const w = this._resultWindow;
    w.setResult(message, commandNames, cols);
    for (const name of Object.keys(handlers)) {
        w.setHandler(name, handlers[name]);
    }
};

Scene_MatrixPuzzle.prototype.closeResultWindow = function () {
    this._resultWindow.close();
    this._resultWindow.hide();
    this._resultWindow.deactivate();
};

Scene_MatrixPuzzle.prototype.isResultOpen = function () {
    return this._resultWindow.visible;
};

//-----------------------------------------------------------------------------
// ハンバーガーメニュー（音量調整・トップに戻る・クレジット）
//-----------------------------------------------------------------------------
// 設定・クレジット表示中にゲーム画面へ被せる暗幕（ぼかしと併用）
Scene_MatrixPuzzle.prototype.createDimLayer = function () {
    const bitmap = new Bitmap(Graphics.width, Graphics.height);
    bitmap.fillRect(0, 0, Graphics.width, Graphics.height, "rgba(0, 0, 0, 0.35)");
    this._dimSprite = new Sprite(bitmap);
    this._dimSprite.visible = false;
    this.addChild(this._dimSprite);
};

// ゲーム画面のぼかしON/OFF（設定・クレジットを開いている間だけ）
Scene_MatrixPuzzle.prototype.setGameBlur = function (active) {
    this._dimSprite.visible = active;
    const targets = [this._backgroundSprite, this._headerSprite, this._hintSprite, this._markContainer];
    if (active && typeof PIXI !== "undefined" && PIXI.filters && PIXI.filters.BlurFilter) {
        if (!this._blurFilter) {
            this._blurFilter = new PIXI.filters.BlurFilter();
            this._blurFilter.blur = 3;
        }
        for (const sprite of targets) sprite.filters = [this._blurFilter];
    } else {
        for (const sprite of targets) sprite.filters = null;
    }
};

Scene_MatrixPuzzle.prototype.createMenuWindows = function () {
    const menuWidth = 280;
    // 右端をハンバーガーアイコンの右端にそろえ、上はヘッダーの下端（y=48）にそろえる
    const menuRect = new Rectangle(MP_MENU_RECT.x + MP_MENU_RECT.w - menuWidth, 48, menuWidth, 204);
    this._menuWindow = new Window_MatrixMenu(menuRect);
    this._menuWindow.setHandler("howto", () => this.openHowto());
    this._menuWindow.setHandler("volume", () => this.openVolume());
    this._menuWindow.setHandler("top", () => mpGoToTitle());
    this._menuWindow.setHandler("credit", () => this.openCredit());
    this._menuWindow.setHandler("close", () => this.closeMenu());
    this._menuWindow.setHandler("cancel", () => this.closeMenu());
    this.addWindow(this._menuWindow);

    const volumeRect = new Rectangle((Graphics.width - 400) / 2, 150, 400, 248);
    this._volumeWindow = new Window_MatrixVolume(volumeRect);
    this._volumeWindow.setHandler("close", () => this.closeVolume());
    this._volumeWindow.setHandler("cancel", () => this.closeVolume());
    this.addWindow(this._volumeWindow);

    const creditRect = new Rectangle((Graphics.width - 640) / 2, (Graphics.height - 328) / 2, 640, 328);
    this._creditWindow = new Window_MatrixCredit(creditRect);
    this._creditWindow.setHandler("close", () => this.closeCredit());
    this._creditWindow.setHandler("cancel", () => this.closeCredit());
    this.addWindow(this._creditWindow);

    const howtoRect = new Rectangle((Graphics.width - 700) / 2, (Graphics.height - 304) / 2, 700, 304);
    this._howtoWindow = new Window_MatrixHowto(howtoRect);
    this._howtoWindow.setHandler("close", () => this.closeHowto());
    this._howtoWindow.setHandler("cancel", () => this.closeHowto());
    this.addWindow(this._howtoWindow);
};

Scene_MatrixPuzzle.prototype.isOverlayOpen = function () {
    return this.isResultOpen() || this._menuWindow.visible ||
        this._volumeWindow.visible || this._creditWindow.visible || this._howtoWindow.visible;
};

Scene_MatrixPuzzle.prototype.openMenu = function () {
    this._menuWindow.show();
    this._menuWindow.open();
    this._menuWindow.select(0);
    this._menuWindow.activate();
};

Scene_MatrixPuzzle.prototype.closeMenu = function () {
    this._menuWindow.close();
    this._menuWindow.hide();
    this._menuWindow.deactivate();
};

Scene_MatrixPuzzle.prototype.openVolume = function () {
    this.closeMenu();
    // 項目数に合わせて高さを詰める（move で contents が作り直されるので refresh は後）
    this._volumeWindow.open();
    this._volumeWindow.refresh();
    const rows = Math.max(1, this._volumeWindow.maxItems());
    const height = this._volumeWindow.fittingHeight(rows);
    const y = Math.floor((Graphics.height - height) / 2);
    this._volumeWindow.move((Graphics.width - 400) / 2, y, 400, height);
    this._volumeWindow.refresh();
    this._volumeWindow.show();
    this._volumeWindow.select(0);
    this._volumeWindow.activate();
    this.setGameBlur(true);
};

Scene_MatrixPuzzle.prototype.closeVolume = function () {
    this._volumeWindow.hide();
    this._volumeWindow.deactivate();
    ConfigManager.save();
    this.setGameBlur(false);
    this.openMenu();
};

Scene_MatrixPuzzle.prototype.openCredit = function () {
    this.closeMenu();
    this._creditWindow.show();
    this._creditWindow.open();
    this._creditWindow.refresh();
    this._creditWindow.select(0);
    this._creditWindow.activate();
    this.setGameBlur(true);
};

Scene_MatrixPuzzle.prototype.closeCredit = function () {
    this._creditWindow.close();
    this._creditWindow.hide();
    this._creditWindow.deactivate();
    this.setGameBlur(false);
    this.openMenu();
};

Scene_MatrixPuzzle.prototype.openHowto = function () {
    this.closeMenu();
    // パズル画面では、その章の導入文つきの版を表示する
    this._howtoWindow.setLines(MP_HOWTO_LINES_CHAPTER);
    this._howtoWindow.show();
    // close() で閉じた窓は openness が 0 のままだと入力を受け付けないので、開け直す
    this._howtoWindow.open();
    this._howtoWindow.refresh();
    this._howtoWindow.select(0);
    this._howtoWindow.activate();
    this.setGameBlur(true);
};

Scene_MatrixPuzzle.prototype.closeHowto = function () {
    this._howtoWindow.close();
    this._howtoWindow.hide();
    this._howtoWindow.deactivate();
    this.setGameBlur(false);
    // 開始時のチュートリアル表示だった場合は、メニューに戻らずそのままゲームへ
    if (this._howtoFromTutorial) {
        this._howtoFromTutorial = false;
    } else {
        this.openMenu();
    }
};

// 画面を開いたら、まず遊び方をチュートリアルとして表示する
Scene_MatrixPuzzle.prototype.start = function () {
    Scene_Base.prototype.start.call(this);
    this._howtoFromTutorial = true;
    this.openHowto();
};

//-----------------------------------------------------------------------------
// パズルの進行
//-----------------------------------------------------------------------------
Scene_MatrixPuzzle.prototype.newPuzzle = function () {
    const seed = Math.floor(Math.random() * 1000000000);
    this._puzzle = MatrixPuzzleCore.generatePuzzle(seed);
    // マークの状態：marks[block][row][col] 0=空 1=× 2=○
    this._marks = [0, 1, 2].map(() =>
        [0, 1, 2].map(() => [0, 0, 0]));
    this._solved = false;
    this.closeResultWindow();
    this.refreshHeaders();
    this.refreshHints();
    this.refreshMarks();
};

Scene_MatrixPuzzle.prototype.refreshHeaders = function () {
    const bitmap = this._headerSprite.bitmap;
    bitmap.clear();
    const puzzle = this._puzzle;

    // 列見出し：属性A（左3列）と属性B（右3列）
    bitmap.fontSize = MP_HEADER_FONT_SIZE;
    for (let col = 0; col < 3; col++) {
        const xA = MP_TABLE_X + MP_HEADER_W + col * MP_CELL_W;
        this.drawHeaderText(bitmap, puzzle.items[col], xA, MP_TABLE_Y, MP_CELL_W, MP_HEADER_H);
        const xB = MP_TABLE_X + MP_HEADER_W + (col + 3) * MP_CELL_W;
        this.drawHeaderText(bitmap, puzzle.places[col], xB, MP_TABLE_Y, MP_CELL_W, MP_HEADER_H);
    }
    // 行見出し：人物（上3行）と属性B（下3行）
    for (let row = 0; row < 3; row++) {
        const yP = MP_TABLE_Y + MP_HEADER_H + row * MP_CELL_H;
        this.drawHeaderText(bitmap, { name: PuzzleData.persons[row], marked: PuzzleData.persons[row] },
            MP_TABLE_X, yP, MP_HEADER_W, MP_CELL_H);
        const yB = MP_TABLE_Y + MP_HEADER_H + (row + 3) * MP_CELL_H;
        this.drawHeaderText(bitmap, puzzle.places[row], MP_TABLE_X, yB, MP_HEADER_W, MP_CELL_H);
    }
};

// 見出し文を、改行候補（marked の /）で折って中央に描く
Scene_MatrixPuzzle.prototype.drawHeaderText = function (bitmap, entry, x, y, w, h) {
    const maxChars = Math.max(2, Math.floor(w / MP_HEADER_FONT_SIZE));
    const lines = MatrixPuzzleCore.wrapPieces(entry.marked.split("/"), maxChars);
    const lineHeight = MP_HEADER_FONT_SIZE + 4;
    let ly = y + Math.floor((h - lines.length * lineHeight) / 2);
    for (const line of lines) {
        bitmap.drawText(line, x, ly, w, lineHeight, "center");
        ly += lineHeight;
    }
};

Scene_MatrixPuzzle.prototype.refreshHints = function () {
    const bitmap = this._hintSprite.bitmap;
    bitmap.clear();
    bitmap.fontSize = MP_HINT_FONT_SIZE;
    for (let speaker = 0; speaker < 3; speaker++) {
        let ly = MP_BUBBLE_Y[speaker];
        for (const hint of this._puzzle.hintsBySpeaker[speaker]) {
            // ヒントの先頭に「・」、本文はぶら下げインデント
            bitmap.drawText("・", MP_BUBBLE_X, ly, MP_HINT_INDENT, MP_HINT_LINE_HEIGHT, "left");
            for (const line of hint.lines) {
                bitmap.drawText(line, MP_BUBBLE_X + MP_HINT_INDENT, ly,
                    MP_BUBBLE_W - MP_HINT_INDENT, MP_HINT_LINE_HEIGHT, "left");
                ly += MP_HINT_LINE_HEIGHT;
            }
        }
    }
};

// マスの矩形（描画位置と当たり判定で同じ計算を使う）
Scene_MatrixPuzzle.prototype.cellRect = function (block, row, col) {
    let x;
    let y;
    if (block === 0) {          // 人物×A
        x = MP_TABLE_X + MP_HEADER_W + col * MP_CELL_W;
        y = MP_TABLE_Y + MP_HEADER_H + row * MP_CELL_H;
    } else if (block === 1) {   // 人物×B
        x = MP_TABLE_X + MP_HEADER_W + (col + 3) * MP_CELL_W;
        y = MP_TABLE_Y + MP_HEADER_H + row * MP_CELL_H;
    } else {                    // B×A
        x = MP_TABLE_X + MP_HEADER_W + col * MP_CELL_W;
        y = MP_TABLE_Y + MP_HEADER_H + (row + 3) * MP_CELL_H;
    }
    return { x: x, y: y, w: MP_CELL_W, h: MP_CELL_H };
};

// 座標→マス（当たらなければ null）
Scene_MatrixPuzzle.prototype.cellAt = function (x, y) {
    const colAll = Math.floor((x - MP_TABLE_X - MP_HEADER_W) / MP_CELL_W);
    const rowAll = Math.floor((y - MP_TABLE_Y - MP_HEADER_H) / MP_CELL_H);
    if (rowAll < 0 || rowAll > 5 || colAll < 0 || colAll > 5) return null;
    if (rowAll >= 3 && colAll >= 3) return null; // 右下（B×B）はマス無し
    const block = rowAll < 3 ? (colAll < 3 ? 0 : 1) : 2;
    return { block: block, row: rowAll % 3, col: colAll % 3 };
};

Scene_MatrixPuzzle.prototype.refreshMarks = function () {
    if (!this._marks || !this._markSprites) return;
    for (let block = 0; block < 3; block++) {
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                const sprite = this._markSprites[block][row * 3 + col];
                const value = this._marks[block][row][col];
                if (value === 0) {
                    sprite.visible = false;
                    continue;
                }
                const bitmap = value === 1 ? this._bitmapX : this._bitmapO;
                sprite.bitmap = bitmap;
                if (bitmap.width > 0) {
                    const scale = 52 / bitmap.width;
                    sprite.scale.set(scale, scale);
                }
                const rect = this.cellRect(block, row, col);
                sprite.x = rect.x + rect.w / 2;
                sprite.y = rect.y + rect.h / 2;
                sprite.visible = true;
            }
        }
    }
};

//-----------------------------------------------------------------------------
// 挙動（プラグインコマンドからも呼ばれる）
//-----------------------------------------------------------------------------
Scene_MatrixPuzzle.prototype.doCheckAnswer = function () {
    if (this._solved) {
        SoundManager.playOk();
        this.newPuzzle();
        return;
    }
    if (this.checkAnswer()) {
        this._solved = true;
        SoundManager.playRecovery();
        this.showResultWindow("正解！", ["もう一度遊ぶ", "タイトルに戻る"], {
            "もう一度遊ぶ": () => {
                this.closeResultWindow();
                this.newPuzzle();
            },
            "タイトルに戻る": () => {
                mpGoToTitle();
            },
        }, 2);
    } else {
        SoundManager.playBuzzer();
        this.showResultWindow("違うみたい", ["再挑戦"], {
            "再挑戦": () => this.closeResultWindow(),
            "cancel": () => this.closeResultWindow(),
        });
    }
};

Scene_MatrixPuzzle.prototype.doResetMarks = function () {
    SoundManager.playCancel();
    this._marks = [0, 1, 2].map(() =>
        [0, 1, 2].map(() => [0, 0, 0]));
    this._solved = false;
    this.closeResultWindow();
    this.refreshMarks();
};

// 答え合わせ：○の位置だけを見る（×はメモ扱い）
Scene_MatrixPuzzle.prototype.checkAnswer = function () {
    const puzzle = this._puzzle;
    const circleSet = block => {
        const set = new Set();
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
                if (this._marks[block][row][col] === 2) set.add(row * 3 + col);
            }
        }
        return set;
    };
    const equals = (set, cells) =>
        set.size === cells.length && cells.every(c => set.has(c));

    // 人物×A：人物p の列は answerA[p]
    if (!equals(circleSet(0), [0, 1, 2].map(p => p * 3 + puzzle.answerA[p]))) return false;
    // 人物×B：人物p の列は answerB[p]
    if (!equals(circleSet(1), [0, 1, 2].map(p => p * 3 + puzzle.answerB[p]))) return false;
    // B×A：行=場所b、列=アイテムa。そのアイテムを持った人物の場所が b
    const cellsBA = [0, 1, 2].map(a => {
        const owner = puzzle.answerA.indexOf(a);
        return puzzle.answerB[owner] * 3 + a;
    });
    if (!equals(circleSet(2), cellsBA)) return false;
    return true;
};

//-----------------------------------------------------------------------------
// 入力
//-----------------------------------------------------------------------------
Scene_MatrixPuzzle.prototype.update = function () {
    Scene_Base.prototype.update.call(this);
    this.updateHighlight();
    if (TouchInput.isTriggered()) {
        this.onTouch();
    }
    if (!this.isOverlayOpen() && Input.isTriggered("cancel")) {
        this.openMenu();
    }
};

Scene_MatrixPuzzle.prototype.updateHighlight = function () {
    if (this._solved || this.isOverlayOpen()) {
        this._highlightSprite.visible = false;
        return;
    }
    const cell = this.cellAt(TouchInput.x, TouchInput.y);
    if (cell) {
        const rect = this.cellRect(cell.block, cell.row, cell.col);
        this._highlightSprite.x = rect.x;
        this._highlightSprite.y = rect.y;
        this._highlightSprite.visible = true;
    } else {
        this._highlightSprite.visible = false;
    }
};

Scene_MatrixPuzzle.prototype.onTouch = function () {
    const x = TouchInput.x;
    const y = TouchInput.y;
    const onMenuIcon = x >= MP_MENU_RECT.x && x < MP_MENU_RECT.x + MP_MENU_RECT.w &&
        y >= MP_MENU_RECT.y && y < MP_MENU_RECT.y + MP_MENU_RECT.h;
    // メニューが開いている時にアイコンをもう一度押したら閉じる
    if (this._menuWindow.visible && onMenuIcon) {
        SoundManager.playCancel();
        this.closeMenu();
        return;
    }
    // ウィンドウ類が出ている間は、表もボタンも操作できない
    if (this.isOverlayOpen()) return;
    // ハンバーガーアイコン
    if (onMenuIcon) {
        SoundManager.playOk();
        this.openMenu();
        return;
    }
    // ボタン領域（透明な当たり判定だけ。プラグインコマンドと同じ挙動を呼ぶ）
    for (const rect of MP_BUTTON_RECTS) {
        if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) {
            if (rect.id === "check") this.doCheckAnswer();
            if (rect.id === "reset") this.doResetMarks();
            return;
        }
    }
    if (this._solved) return;
    const cell = this.cellAt(x, y);
    if (cell) {
        const current = this._marks[cell.block][cell.row][cell.col];
        this._marks[cell.block][cell.row][cell.col] = (current + 1) % 3;
        SoundManager.playCursor();
        this.refreshMarks();
    }
};

//-----------------------------------------------------------------------------
// プラグインコマンド
//-----------------------------------------------------------------------------
function Window_MatrixResult() {
    this.initialize(...arguments);
}

Window_MatrixResult.prototype = Object.create(Window_Command.prototype);
Window_MatrixResult.prototype.constructor = Window_MatrixResult;

Window_MatrixResult.prototype.initialize = function (rect) {
    // refresh が初期化中に呼ばれるので、先にフィールドを用意する
    this._message = "";
    this._commandNames = [];
    this._cols = 1;
    Window_Command.prototype.initialize.call(this, rect);
    this.hide();
    this.deactivate();
};

Window_MatrixResult.prototype.makeCommandList = function () {
    for (const name of this._commandNames) {
        this.addCommand(name, name);
    }
};

Window_MatrixResult.prototype.itemTextAlign = function () {
    return "center";
};

Window_MatrixResult.prototype.maxCols = function () {
    return this._cols;
};

// コマンドの位置を、メッセージの行分だけ下げる
Window_MatrixResult.prototype.itemRect = function (index) {
    const rect = Window_Command.prototype.itemRect.call(this, index);
    rect.y += MP_RESULT_MESSAGE_H;
    return rect;
};

Window_MatrixResult.prototype.refresh = function () {
    // 親の refresh が contents を作り直すので、メッセージは後に描く
    Window_Command.prototype.refresh.call(this);
    if (this._message) {
        this.contents.fontSize = MP_RESULT_FONT_SIZE;
        this.contents.drawText(this._message, 0, 0, this.innerWidth, MP_RESULT_MESSAGE_H, "center");
        this.resetFontSettings();
    }
};

// 表示内容をセットして、画面中央に開く（cols はボタンの列数）
Window_MatrixResult.prototype.setResult = function (message, commandNames, cols) {
    this._message = message;
    this._commandNames = commandNames;
    this._cols = cols || 1;
    const rows = Math.ceil(commandNames.length / this._cols);
    const height = $gameSystem.windowPadding() * 2 + MP_RESULT_MESSAGE_H + rows * this.itemHeight();
    const x = (Graphics.width - MP_RESULT_W) / 2;
    const y = (Graphics.height - height) / 2;
    this.move(x, y, MP_RESULT_W, height);
    this.refresh();
    this.select(0);
    this.show();
    this.open();
    this.activate();
};

function Window_MatrixMenu() {
    this.initialize(...arguments);
}

Window_MatrixMenu.prototype = Object.create(Window_Command.prototype);
Window_MatrixMenu.prototype.constructor = Window_MatrixMenu;

Window_MatrixMenu.prototype.initialize = function (rect) {
    Window_Command.prototype.initialize.call(this, rect);
    this.move(rect.x, rect.y, rect.width, this.fittingHeight(5));
    // move で contents が作り直されて描画が消えるので、高さ確定後に描き直す
    this.refresh();
    this.hide();
    this.deactivate();
};

Window_MatrixMenu.prototype.makeCommandList = function () {
    this.addCommand("遊び方", "howto");
    this.addCommand("音量調整", "volume");
    this.addCommand("タイトルに戻る", "top");
    this.addCommand("クレジット", "credit");
    this.addCommand("閉じる", "close");
};

function Window_MatrixVolume() {
    this.initialize(...arguments);
}

Window_MatrixVolume.prototype = Object.create(Window_Options.prototype);
Window_MatrixVolume.prototype.constructor = Window_MatrixVolume;

Window_MatrixVolume.prototype.initialize = function (rect) {
    Window_Options.prototype.initialize.call(this, rect);
    this.hide();
    this.deactivate();
};

// 音量の項目（別プラグインで絞られていてもそのまま）の末尾に「閉じる」を足す
Window_MatrixVolume.prototype.makeCommandList = function () {
    Window_Options.prototype.makeCommandList.call(this);
    this.addCommand("閉じる", "close");
};

Window_MatrixVolume.prototype.processOk = function () {
    if (this.currentSymbol() === "close") {
        SoundManager.playOk();
        this.callHandler("close");
    } else {
        Window_Options.prototype.processOk.call(this);
    }
};

// 「閉じる」の行は値（OFFなど）を描かず、文字だけを中央寄せにする
Window_MatrixVolume.prototype.drawItem = function (index) {
    if (this.commandSymbol(index) === "close") {
        const rect = this.itemLineRect(index);
        this.resetTextColor();
        this.changePaintOpacity(this.isCommandEnabled(index));
        this.drawText(this.commandName(index), rect.x, rect.y, rect.width, "center");
        this.changePaintOpacity(true);
    } else {
        Window_Options.prototype.drawItem.call(this, index);
    }
};

// クレジット本文の高さ（タイトル＋3行ぶん）
const MP_CREDIT_TEXT_H = 248;

function Window_MatrixCredit() {
    this.initialize(...arguments);
}

Window_MatrixCredit.prototype = Object.create(Window_Command.prototype);
Window_MatrixCredit.prototype.constructor = Window_MatrixCredit;

Window_MatrixCredit.prototype.initialize = function (rect) {
    Window_Command.prototype.initialize.call(this, rect);
    this.hide();
    this.deactivate();
};

Window_MatrixCredit.prototype.makeCommandList = function () {
    this.addCommand("閉じる", "close");
};

Window_MatrixCredit.prototype.itemTextAlign = function () {
    return "center";
};

// 「閉じる」の位置を、クレジット本文の分だけ下げる
Window_MatrixCredit.prototype.itemRect = function (index) {
    const rect = Window_Command.prototype.itemRect.call(this, index);
    rect.y += MP_CREDIT_TEXT_H;
    return rect;
};

Window_MatrixCredit.prototype.refresh = function () {
    // 親の refresh が contents を作り直すので、本文は後に描く
    Window_Command.prototype.refresh.call(this);
    this.contents.fontSize = 26;
    this.drawText("Matrix Puzzle in Totorikipos", 0, 4, this.innerWidth, "center");
    this.contents.fontSize = 20;
    this.drawText("制作・デザイン：ユーチャリス", 0, 58, this.innerWidth, "center");
    this.drawText("音楽：「瞑想のピアノ」 lei（OpenTracks）", 0, 92, this.innerWidth, "center");
    this.drawText("コーディング補助：死神さん（Muse）", 0, 126, this.innerWidth, "center");
    this.drawText("プラグイン：トリアコンタン,ケケー,ルルの教会", 0, 160, this.innerWidth, "center");
    this.drawText("制作ツール：RPGツクールMZ,Visual Studio Code,Photoshop", 0, 194, this.innerWidth, "center");
    this.resetFontSettings();
};

// 遊び方の本文（章ごとの版）：パズル画面で表示する。先頭行がその章の導入文になる
const MP_HOWTO_LINES_CHAPTER = [
    "三姉妹はそれぞれ、別の場所を1つ訪れ、別のお土産を1つ買いました。",
    "ヒントを読んで、誰が・どこで・何を買ったのか推理しましょう。",
    "マスをタップするたびに × → ○ → 空白 と切り替わります。",
    "○の位置がすべて正解と一致すればクリアです。",
    "「答え合わせ」ボタンで、いつでも確認できます。",
];

// 遊び方の本文（共通版）：タイトル画面で表示する。どの章にも当てはまるルールだけ
const MP_HOWTO_LINES_COMMON = [
    "ヒントを読んで、登場人物と項目の正しい組み合わせを推理するパズルです。",
    "マスをタップするたびに × → ○ → 空白 と切り替わります。",
    "○の位置がすべて正解と一致すればクリアです。",
    "「答え合わせ」ボタンで、いつでも確認できます。",
];

function Window_MatrixHowto() {
    this.initialize(...arguments);
}

Window_MatrixHowto.prototype = Object.create(Window_Command.prototype);
Window_MatrixHowto.prototype.constructor = Window_MatrixHowto;

Window_MatrixHowto.prototype.initialize = function (rect) {
    Window_Command.prototype.initialize.call(this, rect);
    this._lines = MP_HOWTO_LINES_CHAPTER;
    this.hide();
    this.deactivate();
};

// 本文を差し替える（行数に合わせてウィンドウの高さも変える）
Window_MatrixHowto.prototype.setLines = function (lines) {
    this._lines = lines;
    const height = this.textHeight() + 76;
    this.move(this.x, (Graphics.height - height) / 2, this.width, height);
};

// 本文部分の高さ（タイトル＋行数ぶん＋余白）
Window_MatrixHowto.prototype.textHeight = function () {
    const lines = this._lines || MP_HOWTO_LINES_CHAPTER;
    return 78 + lines.length * 30;
};

Window_MatrixHowto.prototype.makeCommandList = function () {
    this.addCommand("閉じる", "close");
};

Window_MatrixHowto.prototype.itemTextAlign = function () {
    return "center";
};

// 「閉じる」の位置を、本文の分だけ下げる
Window_MatrixHowto.prototype.itemRect = function (index) {
    const rect = Window_Command.prototype.itemRect.call(this, index);
    rect.y += this.textHeight();
    return rect;
};

Window_MatrixHowto.prototype.refresh = function () {
    // 親の refresh が contents を作り直すので、本文は後に描く
    Window_Command.prototype.refresh.call(this);
    this.contents.fontSize = 32;
    this.drawText("【遊び方】", 0, 5, this.innerWidth, "center");
    this.contents.fontSize = 20;
    const lines = this._lines || MP_HOWTO_LINES_CHAPTER;
    for (let i = 0; i < lines.length; i++) {
        this.drawText(lines[i], 10, 48 + i * 30, this.innerWidth - 16, "left");
    }
    this.resetFontSettings();
};

// カーソルの点滅アニメーションを止めて、選択中の項目を静かに明るく示す
function mpInstallCalmCursor(proto, parentClass) {
    proto.update = function () {
        parentClass.prototype.update.call(this);
        this._animationCount = 0;
        if (this._cursorSprite) this._cursorSprite.alpha = 1;
    };
}

mpInstallCalmCursor(Window_MatrixMenu.prototype, Window_Command);
mpInstallCalmCursor(Window_MatrixResult.prototype, Window_Command);
mpInstallCalmCursor(Window_MatrixVolume.prototype, Window_Options);
mpInstallCalmCursor(Window_MatrixCredit.prototype, Window_Command);
mpInstallCalmCursor(Window_MatrixHowto.prototype, Window_Command);

// タイトル画面へ戻る：マップ2へ場所移動して、マップ側のイベントにタイトル画面を開かせる
// 遷移前にピクチャ1〜20（画像1〜6・文字画像11〜17＋予備）を消して初期化する
function mpGoToTitle() {
    for (let i = 1; i <= 20; i++) {
        $gameScreen.erasePicture(i);
    }
    $gamePlayer.reserveTransfer(2, 1, 1, 0, 0);
    SceneManager.pop();
}

function mpCurrentPuzzleScene() {
    const scene = SceneManager._scene;
    return scene instanceof Scene_MatrixPuzzle ? scene : null;
}

PluginManager.registerCommand("SceneMatrixPuzzle", "StartPuzzle", () => {
    SceneManager.push(Scene_MatrixPuzzle);
});

PluginManager.registerCommand("SceneMatrixPuzzle", "CheckAnswer", () => {
    const scene = mpCurrentPuzzleScene();
    if (scene) scene.doCheckAnswer();
});

PluginManager.registerCommand("SceneMatrixPuzzle", "ResetMarks", () => {
    const scene = mpCurrentPuzzleScene();
    if (scene) scene.doResetMarks();
});
