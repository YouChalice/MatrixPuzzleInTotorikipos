/*:ja
 * @target MZ
 * @plugindesc タイトル画面（マップ2の背景＋パネル選択＋ハンバーガーメニュー）
 * @author YouChalice
 *
 * @command StartTitle
 * @text タイトル画面を開く
 * @desc タイトル画面シーンへ遷移します。マップ2のオートランイベントから呼びます。
 *
 * @help
 * プラグインの並び順：SceneMatrixPuzzle.js の「下」に置いてください
 * （メニュー系ウィンドウのクラスを共用しています）。
 * マップ2（タイトル画面のマップ）の遠景に、パネル抜きの背景を設定してください。
 * パネル画像は img/pictures/Top/ の TTSLJ_OFF / TTSLJ_ON / ComingSoon を使います。
 * パネル1をクリックすると、マップ1（パズル画面）へ場所移動して開始します。
 */

//-----------------------------------------------------------------------------
// Scene_MatrixTitle
// タイトル画面：背景はマップ画面のスナップショット、パネルはピクチャとして重ねる
//-----------------------------------------------------------------------------
function Scene_MatrixTitle() {
    this.initialize(...arguments);
}

Scene_MatrixTitle.prototype = Object.create(Scene_Base.prototype);
Scene_MatrixTitle.prototype.constructor = Scene_MatrixTitle;

Scene_MatrixTitle.prototype.initialize = function () {
    Scene_Base.prototype.initialize.call(this);
};

// パネルの配置（デザイン画から実測。画像は 179×387）
const MT_PANEL_X = [372, 560, 747];
const MT_PANEL_Y = 260;
const MT_PANEL_W = 179;
const MT_PANEL_H = 387;
const MT_MENU_RECT = { x: 1226, y: 2, w: 52, h: 54 }; // ハンバーガーアイコン（パズル画面と同じ位置）

Scene_MatrixTitle.prototype.create = function () {
    Scene_Base.prototype.create.call(this);
    this.createBackground();
    this.createPanels();
    this.createDimLayer();
    this.createWindowLayer();
    this.createMenuWindows();
};

Scene_MatrixTitle.prototype.createBackground = function () {
    this._backgroundSprite = new Sprite(SceneManager.backgroundBitmap());
    this.addChild(this._backgroundSprite);
};

Scene_MatrixTitle.prototype.createPanels = function () {
    this._panelOffBitmap = ImageManager.loadPicture("Top/TTSLJ_OFF");
    this._panelOnBitmap = ImageManager.loadPicture("Top/TTSLJ_ON");
    this._panelSprites = [];
    // パネル1は OFF の上に ON を重ねて、ホバーでクロスフェードさせる
    const offSprite = new Sprite(this._panelOffBitmap);
    offSprite.x = MT_PANEL_X[0];
    offSprite.y = MT_PANEL_Y;
    this.addChild(offSprite);
    this._panelSprites.push(offSprite);
    this._panelOnSprite = new Sprite(this._panelOnBitmap);
    this._panelOnSprite.x = MT_PANEL_X[0];
    this._panelOnSprite.y = MT_PANEL_Y;
    this._panelOnSprite.opacity = 0;
    this.addChild(this._panelOnSprite);
    this._panelSprites.push(this._panelOnSprite);
    for (let i = 1; i < 3; i++) {
        const sprite = new Sprite(ImageManager.loadPicture("Top/ComingSoon"));
        sprite.x = MT_PANEL_X[i];
        sprite.y = MT_PANEL_Y;
        this.addChild(sprite);
        this._panelSprites.push(sprite);
    }
    this._panelFadeTarget = 0;
};

Scene_MatrixTitle.prototype.createDimLayer = function () {
    const bitmap = new Bitmap(Graphics.width, Graphics.height);
    bitmap.fillRect(0, 0, Graphics.width, Graphics.height, "rgba(0, 0, 0, 0.35)");
    this._dimSprite = new Sprite(bitmap);
    this._dimSprite.visible = false;
    this.addChild(this._dimSprite);
};

Scene_MatrixTitle.prototype.setGameBlur = function (active) {
    this._dimSprite.visible = active;
    const targets = [this._backgroundSprite, ...this._panelSprites];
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

//-----------------------------------------------------------------------------
// ハンバーガーメニュー（中身はパズル画面と同じ。ただし「トップに戻る」は無し）
//-----------------------------------------------------------------------------
Scene_MatrixTitle.prototype.createMenuWindows = function () {
    const menuWidth = 280;
    // 右端をハンバーガーアイコンの右端にそろえ、上はヘッダーの下端（y=48）にそろえる
    const menuRect = new Rectangle(MT_MENU_RECT.x + MT_MENU_RECT.w - menuWidth, 48, menuWidth, 168);
    this._menuWindow = new Window_MatrixTitleMenu(menuRect);
    this._menuWindow.setHandler("howto", () => this.openHowto());
    this._menuWindow.setHandler("volume", () => this.openVolume());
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

Scene_MatrixTitle.prototype.isOverlayOpen = function () {
    return this._menuWindow.visible || this._volumeWindow.visible ||
        this._creditWindow.visible || this._howtoWindow.visible;
};

Scene_MatrixTitle.prototype.openMenu = function () {
    this._menuWindow.show();
    this._menuWindow.open();
    this._menuWindow.select(0);
    this._menuWindow.activate();
};

Scene_MatrixTitle.prototype.closeMenu = function () {
    this._menuWindow.close();
    this._menuWindow.hide();
    this._menuWindow.deactivate();
};

Scene_MatrixTitle.prototype.openVolume = function () {
    this.closeMenu();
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

Scene_MatrixTitle.prototype.closeVolume = function () {
    this._volumeWindow.hide();
    this._volumeWindow.deactivate();
    ConfigManager.save();
    this.setGameBlur(false);
    this.openMenu();
};

Scene_MatrixTitle.prototype.openCredit = function () {
    this.closeMenu();
    this._creditWindow.show();
    this._creditWindow.open();
    this._creditWindow.refresh();
    this._creditWindow.select(0);
    this._creditWindow.activate();
    this.setGameBlur(true);
};

Scene_MatrixTitle.prototype.closeCredit = function () {
    this._creditWindow.close();
    this._creditWindow.hide();
    this._creditWindow.deactivate();
    this.setGameBlur(false);
    this.openMenu();
};

Scene_MatrixTitle.prototype.openHowto = function () {
    this.closeMenu();
    // タイトル画面では、どの章にも当てはまる共通版を表示する
    this._howtoWindow.setLines(MP_HOWTO_LINES_COMMON);
    this._howtoWindow.show();
    this._howtoWindow.open();
    this._howtoWindow.refresh();
    this._howtoWindow.select(0);
    this._howtoWindow.activate();
    this.setGameBlur(true);
};

Scene_MatrixTitle.prototype.closeHowto = function () {
    this._howtoWindow.close();
    this._howtoWindow.hide();
    this._howtoWindow.deactivate();
    this.setGameBlur(false);
    this.openMenu();
};

//-----------------------------------------------------------------------------
// 入力
//-----------------------------------------------------------------------------
Scene_MatrixTitle.prototype.update = function () {
    Scene_Base.prototype.update.call(this);
    this.updateHover();
    if (TouchInput.isTriggered()) {
        this.onTouch();
    }
    if (!this.isOverlayOpen() && Input.isTriggered("cancel")) {
        this.openMenu();
    }
};

Scene_MatrixTitle.prototype.isOnPanel1 = function (x, y) {
    return x >= MT_PANEL_X[0] && x < MT_PANEL_X[0] + MT_PANEL_W &&
        y >= MT_PANEL_Y && y < MT_PANEL_Y + MT_PANEL_H;
};

const MT_FADE_SPEED = 18; // クロスフェードの速さ（1フレームあたりの不透明度の変化量）

Scene_MatrixTitle.prototype.updateHover = function () {
    const hovered = !this.isOverlayOpen() && this.isOnPanel1(TouchInput.x, TouchInput.y);
    this._panelFadeTarget = hovered ? 255 : 0;
    // ON画像の不透明度を目標へ少しずつ近づける
    const sprite = this._panelOnSprite;
    if (sprite.opacity < this._panelFadeTarget) {
        sprite.opacity = Math.min(this._panelFadeTarget, sprite.opacity + MT_FADE_SPEED);
    } else if (sprite.opacity > this._panelFadeTarget) {
        sprite.opacity = Math.max(this._panelFadeTarget, sprite.opacity - MT_FADE_SPEED);
    }
};

Scene_MatrixTitle.prototype.onTouch = function () {
    const x = TouchInput.x;
    const y = TouchInput.y;
    const onMenuIcon = x >= MT_MENU_RECT.x && x < MT_MENU_RECT.x + MT_MENU_RECT.w &&
        y >= MT_MENU_RECT.y && y < MT_MENU_RECT.y + MT_MENU_RECT.h;
    // メニューが開いている時にアイコンをもう一度押したら閉じる
    if (this._menuWindow.visible && onMenuIcon) {
        SoundManager.playCancel();
        this.closeMenu();
        return;
    }
    if (this.isOverlayOpen()) return;
    if (onMenuIcon) {
        SoundManager.playOk();
        this.openMenu();
        return;
    }
    // パネル1（プチ旅行）をクリックで開始。マップ1へ移動するとパズル画面が開く
    if (this.isOnPanel1(x, y)) {
        SoundManager.playOk();
        // 遷移前にピクチャ1〜20を消して初期化する（タイトル側の表示の残り対策）
        for (let i = 1; i <= 20; i++) {
            $gameScreen.erasePicture(i);
        }
        $gamePlayer.reserveTransfer(1, 1, 1, 0, 0);
        SceneManager.pop();
    }
};

function Window_MatrixTitleMenu() {
    this.initialize(...arguments);
}

Window_MatrixTitleMenu.prototype = Object.create(Window_Command.prototype);
Window_MatrixTitleMenu.prototype.constructor = Window_MatrixTitleMenu;

Window_MatrixTitleMenu.prototype.initialize = function (rect) {
    Window_Command.prototype.initialize.call(this, rect);
    this.move(rect.x, rect.y, rect.width, this.fittingHeight(4));
    // move で contents が作り直されて描画が消えるので、高さ確定後に描き直す
    this.refresh();
    this.hide();
    this.deactivate();
};

Window_MatrixTitleMenu.prototype.makeCommandList = function () {
    this.addCommand("遊び方", "howto");
    this.addCommand("音量調整", "volume");
    this.addCommand("クレジット", "credit");
    this.addCommand("閉じる", "close");
};

mpInstallCalmCursor(Window_MatrixTitleMenu.prototype, Window_Command);

PluginManager.registerCommand("SceneMatrixTitle", "StartTitle", () => {
    SceneManager.push(Scene_MatrixTitle);
});
