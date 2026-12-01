/*:ja
 * @target MZ
 * @plugindesc MatrixPuzzleCore
 * @author YouChalice
 * @================== command =====================
 * @command 
 * @text システム実行
 * @desc システムを実行します。
 * @================================================
 * 
 * @============ この長さに合わせるとヘルプではみ出ない =============
 * @help
 * マトリックスパズルの生成ロジック（画面に依存しない中核部分）。
 * RPG Maker MZ のプラグインからも、Node の検証からも同じコードを使える。
 * 
 * やっていること：
 *   1. 答えをランダムで決める（属性A・Bの割り当て）
 *   2. 答えに対して「真」になるヒント文の候補を全部作る
 *   3. 候補を1つずつ選んで、解の候補が1つに絞れるか検算する
 *   4. ヒントを三姉妹の吹き出しへ、行数予算（1人7行まで）に収まるよう配る
 *   5. 文は部品（文節）の境目でのみ改行する
 * 
 * 使い方：
 *   const puzzle = MatrixPuzzleCore.generatePuzzle(12345);
 *   puzzle.items / puzzle.places       … 今回選ばれた属性A・B（各3つ）
 *   puzzle.answerA / puzzle.answerB    … 答え（人物インデックス→属性の位置）
 *   puzzle.hintsBySpeaker[0..2]        … 人物ごとのヒント { text, lines, logic }
 */
"use strict";

const MatrixPuzzleCore = (() => {

    // 調整用の定数
    const MAX_CHARS_PER_LINE = 14;  // ヒント文の1行の文字数（18px想定・行頭の「・」の分を引いてある）
    const LINE_BUDGET = 7;          // 吹き出し1つに入る行数
    const MAX_HINTS_PER_SPEAKER = 3;
    const TARGET_HINTS = 6;         // ヒント総数の目標
    const MAX_HINTS = 9;            // ヒント総数の上限
    const MAX_DIRECT_POS = 2;       // 直接型の肯定（答えを直接言う文）の上限。簡単すぎ防止
    const MAX_ATTEMPTS = 100;       // 配分に失敗したときの再試行回数

    //-------------------------------------------------------------------------
    // 乱数（シード付き。再現できるように自前で持つ）
    //-------------------------------------------------------------------------
    function createRng(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffle(array, rng) {
        const result = array.slice();
        for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = result[i]; result[i] = result[j]; result[j] = tmp;
        }
        return result;
    }

    function pick(array, rng) {
        return array[Math.floor(rng() * array.length)];
    }

    //-------------------------------------------------------------------------
    // 答えの候補（割り当て）全部。人物3人×属性2種なので 6×6=36通り。
    // 割り当ては { a: [人物0のA, 人物1のA, 人物2のA], b: [...] } という形。
    // 値は「選ばれた3属性の中の位置」（0..2）。
    //-------------------------------------------------------------------------
    function allAssignments() {
        const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
        const result = [];
        for (const a of perms) {
            for (const b of perms) {
                result.push({ a: a, b: b });
            }
        }
        return result;
    }

    //-------------------------------------------------------------------------
    // ヒント文の論理（statement）が、ある割り当てのもとで真かどうか。
    // statement は { logic, p, a, b }（使わない欄は -1）。
    //-------------------------------------------------------------------------
    function statementHolds(statement, assignment) {
        switch (statement.logic) {
            case "PA_POS": return assignment.a[statement.p] === statement.a;
            case "PA_NEG": return assignment.a[statement.p] !== statement.a;
            case "PB_POS": return assignment.b[statement.p] === statement.b;
            case "PB_NEG": return assignment.b[statement.p] !== statement.b;
            case "AB_POS": return assignment.b[assignment.a.indexOf(statement.a)] === statement.b;
            case "AB_NEG": return assignment.b[assignment.a.indexOf(statement.a)] !== statement.b;
        }
        return false;
    }

    // 答えに対して真になる statement を全部作る
    function trueStatements(answer) {
        const result = [];
        const logics = ["PA_POS", "PA_NEG", "PB_POS", "PB_NEG", "AB_POS", "AB_NEG"];
        for (const logic of logics) {
            if (logic.startsWith("PA")) {
                for (let p = 0; p < 3; p++) {
                    for (let a = 0; a < 3; a++) {
                        const st = { logic: logic, p: p, a: a, b: -1 };
                        if (statementHolds(st, answer)) result.push(st);
                    }
                }
            } else if (logic.startsWith("PB")) {
                for (let p = 0; p < 3; p++) {
                    for (let b = 0; b < 3; b++) {
                        const st = { logic: logic, p: p, a: -1, b: b };
                        if (statementHolds(st, answer)) result.push(st);
                    }
                }
            } else {
                for (let a = 0; a < 3; a++) {
                    for (let b = 0; b < 3; b++) {
                        const st = { logic: logic, p: -1, a: a, b: b };
                        if (statementHolds(st, answer)) result.push(st);
                    }
                }
            }
        }
        return result;
    }

    // statement が触れている要素（言及カバーの判定用）
    function mentionsOf(statement) {
        const result = { persons: [], items: [], places: [] };
        if (statement.p >= 0) result.persons.push(statement.p);
        if (statement.a >= 0) result.items.push(statement.a);
        if (statement.b >= 0) result.places.push(statement.b);
        return result;
    }

    function isDirectPos(statement) {
        return statement.logic === "PA_POS" || statement.logic === "PB_POS";
    }

    //-------------------------------------------------------------------------
    // ヒント選別：解の候補が1つに絞れるまで、効果の大きい文から選ぶ。
    // ・直接型の肯定は MAX_DIRECT_POS 個まで（答えを直接言いすぎない）
    // ・まだ触れていない人物・属性に触れる文を少し優先する（満遍なく伝える）
    // ・一意になったあとも TARGET_HINTS 個までは、言及を増やす文を足す
    //-------------------------------------------------------------------------
    function selectStatements(answer, rng) {
        const pool = trueStatements(answer);
        const chosen = [];
        let candidates = allAssignments();
        const mentioned = { persons: new Set(), items: new Set(), places: new Set() };
        let directPosCount = 0;

        const applyMention = (st) => {
            const m = mentionsOf(st);
            m.persons.forEach(v => mentioned.persons.add(v));
            m.items.forEach(v => mentioned.items.add(v));
            m.places.forEach(v => mentioned.places.add(v));
        };
        const coverageGain = (st) => {
            const m = mentionsOf(st);
            let gain = 0;
            m.persons.forEach(v => { if (!mentioned.persons.has(v)) gain++; });
            m.items.forEach(v => { if (!mentioned.items.has(v)) gain++; });
            m.places.forEach(v => { if (!mentioned.places.has(v)) gain++; });
            return gain;
        };

        while (chosen.length < MAX_HINTS) {
            const unique = candidates.length === 1;
            if (unique && chosen.length >= TARGET_HINTS) break;

            let best = null;
            let bestScore = null;
            for (const st of shuffle(pool, rng)) {
                if (chosen.includes(st)) continue;
                if (isDirectPos(st) && directPosCount >= MAX_DIRECT_POS) continue;
                const rest = candidates.filter(asg => statementHolds(st, asg)).length;
                if (!unique && rest >= candidates.length) continue; // 絞れない文は今は選ばない
                // 一意になったあとは、目標個数までは「まだ使っていない論理の型」を優先して足す。
                // （論理的には冗長でも、推理の手がかりの見た目は増える）
                const variety = chosen.some(c => c.logic === st.logic) ? 0 : 1;
                const score = unique
                    ? -coverageGain(st) * 10 - variety * 5 + rng() * 2
                    : rest * 10 - coverageGain(st) * 3 + rng() * 2;
                if (bestScore === null || score < bestScore) {
                    bestScore = score;
                    best = st;
                }
            }
            if (!best) break;
            chosen.push(best);
            if (isDirectPos(best)) directPosCount++;
            applyMention(best);
            candidates = candidates.filter(asg => statementHolds(best, asg));
        }
        return { statements: chosen, candidateCount: candidates.length };
    }

    //-------------------------------------------------------------------------
    // 文の組み立てと改行。
    // 部品（文節）の列を作り、境目でのみ折るので、単語の途中で切れない。
    //-------------------------------------------------------------------------
    function buildPieces(statement, template, speakerName, items, places) {
        // 文面は話者ごとの完成文（語尾まで含む）を使う。語尾の後付けはしない
        const pieces = [];
        for (const chunk of template.surfaces[speakerName]) {
            if (chunk.text) {
                pieces.push(chunk.text);
            } else if (chunk.slot === "P") {
                const targetName = PuzzleData.persons[statement.p];
                pieces.push(PuzzleData.address[speakerName][targetName]);
            } else if (chunk.slot === "A") {
                items[statement.a].marked.split("/").forEach(s => pieces.push(s));
            } else if (chunk.slot === "B") {
                places[statement.b].marked.split("/").forEach(s => pieces.push(s));
            }
        }
        return pieces;
    }

    function wrapPieces(pieces, maxChars) {
        const lines = [];
        let line = "";
        for (const piece of pieces) {
            if (line !== "" && line.length + piece.length > maxChars) {
                lines.push(line);
                line = piece;
            } else {
                line += piece;
            }
        }
        if (line !== "") lines.push(line);
        return lines;
    }

    //-------------------------------------------------------------------------
    // ヒントを三姉妹へ配る。
    // 行数は「言う人」で変わる（呼び方と語尾の長さが違う）ので、
    // 人ごとに実測して、行数予算に収まる組み合わせを探す。
    //-------------------------------------------------------------------------
    function assignSpeakers(statements, items, places, rng) {
        // 各ヒント×各人物で、文面（型）と行数を先に計算する
        const options = statements.map(st => {
            const templates = PuzzleData.templates.filter(t => t.logic === st.logic);
            const template = pick(templates, rng);
            return PuzzleData.persons.map((speakerName, speaker) => {
                const pieces = buildPieces(st, template, speakerName, items, places);
                const lines = wrapPieces(pieces, MAX_CHARS_PER_LINE);
                return { speaker: speaker, template: template, pieces: pieces, lines: lines };
            });
        });

        // 行数の多いヒントから順に、予算の空いている人へ入れる
        const order = options.map((_, i) => i).sort((x, y) => {
            const minX = Math.min(...options[x].map(o => o.lines.length));
            const minY = Math.min(...options[y].map(o => o.lines.length));
            return minY - minX;
        });
        const usedLines = [0, 0, 0];
        const usedCount = [0, 0, 0];
        const assigned = new Array(statements.length).fill(null);

        for (const i of order) {
            let bestSpeaker = -1;
            let bestRest = -1;
            for (let s = 0; s < 3; s++) {
                const lines = options[i][s].lines.length;
                if (usedCount[s] >= MAX_HINTS_PER_SPEAKER) continue;
                if (usedLines[s] + lines > LINE_BUDGET) continue;
                const rest = LINE_BUDGET - (usedLines[s] + lines);
                if (rest > bestRest) { bestRest = rest; bestSpeaker = s; }
            }
            if (bestSpeaker < 0) return null; // 入り切らないので失敗を返す
            assigned[i] = options[i][bestSpeaker];
            usedLines[bestSpeaker] += options[i][bestSpeaker].lines.length;
            usedCount[bestSpeaker]++;
        }

        // 誰も喋っていない人がいたら、一番行数の少ないヒントを1つ移す
        for (let s = 0; s < 3; s++) {
            if (usedCount[s] > 0) continue;
            let moveFrom = -1;
            let moveHint = -1;
            let moveLines = Infinity;
            for (let i = 0; i < assigned.length; i++) {
                const from = assigned[i].speaker;
                if (usedCount[from] < 2) continue;
                // 移す先の人で組み立て直した行数で判定する
                const alt = options[i][s];
                if (alt.lines.length < moveLines) {
                    moveLines = alt.lines.length;
                    moveFrom = from;
                    moveHint = i;
                }
            }
            if (moveHint < 0) return null;
            usedLines[moveFrom] -= assigned[moveHint].lines.length;
            usedCount[moveFrom]--;
            assigned[moveHint] = options[moveHint][s];
            usedLines[s] += moveLines;
            usedCount[s]++;
            if (usedLines[s] > LINE_BUDGET) return null;
        }

        return assigned;
    }

    //-------------------------------------------------------------------------
    // パズル生成の本体。配分まで成功したものを返す。
    //-------------------------------------------------------------------------
    function generatePuzzle(seed) {
        const rng = createRng(seed);
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const items = shuffle(PuzzleData.poolA, rng).slice(0, 3);
            const places = shuffle(PuzzleData.poolB, rng).slice(0, 3);
            const answer = {
                a: shuffle([0, 1, 2], rng),
                b: shuffle([0, 1, 2], rng),
            };

            const selected = selectStatements(answer, rng);
            if (selected.candidateCount !== 1) continue; // 一意に絞れなかったらやり直し

            const assigned = assignSpeakers(selected.statements, items, places, rng);
            if (!assigned) continue; // 吹き出しに入り切らなかったらやり直し

            const hintsBySpeaker = [[], [], []];
            assigned.forEach((entry, i) => {
                hintsBySpeaker[entry.speaker].push({
                    statement: selected.statements[i],
                    templateId: entry.template.id,
                    text: entry.pieces.join(""),
                    lines: entry.lines,
                });
            });

            return {
                seed: seed,
                items: items,
                places: places,
                answerA: answer.a,
                answerB: answer.b,
                hintsBySpeaker: hintsBySpeaker,
            };
        }
        return null;
    }

    // 検算用：ヒントの statement 列から解の候補数を数える
    function countSolutions(statements) {
        return allAssignments().filter(asg =>
            statements.every(st => statementHolds(st, asg))).length;
    }

    return {
        generatePuzzle: generatePuzzle,
        countSolutions: countSolutions,
        statementHolds: statementHolds,
        wrapPieces: wrapPieces,
        MAX_CHARS_PER_LINE: MAX_CHARS_PER_LINE,
        LINE_BUDGET: LINE_BUDGET,
    };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = MatrixPuzzleCore;
}
