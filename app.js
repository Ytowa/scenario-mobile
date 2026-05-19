/**
 * Core Logic: ASCII=0.5, Full-width=1.0
 */
const CHAR_THRESHOLD = 20;
const SKIP_LINES = 10;

function getCharWidth(char) {
    const code = char.charCodeAt(0);
    return code <= 0x007E ? 0.5 : 1.0;
}

function escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return text.replace(/[&<>"']/g, function(m) { return map[m]; });
}

function categorizeLine(line, prevType) {
    const trimmed = line.trim();
    if (trimmed === '') return 'blank';
    if (trimmed.match(/^(〇|同|INT\.|EXT\.)/)) return 'h';
    const bracketIdx = line.indexOf('「');
    if (bracketIdx !== -1) {
        const namePart = line.substring(0, bracketIdx).trim();
        if (namePart.length > 0 && namePart.length <= 20 && !/[。！？]/.test(namePart)) {
            return 'd';
        }
    }
    if (line.startsWith(' ') && !line.startsWith('  ') && prevType === 'd') return 'd';
    return 'a';
}

function getMarkerHtml(type) {
    const labels = { h: '柱', d: 'セ', a: '', blank: '' };
    if (type === 'blank' || type === 'a') return `<span class="marker marker-a">${labels[type]}</span>`;
    return `<span class="marker marker-${type}">${labels[type]}</span>`;
}

function calcLineWidth(line) {
    let width = 0;
    for (const char of line) width += getCharWidth(char);
    return width;
}

/**
 * UI References
 */
const editor = document.getElementById('editor');
const backdrop = document.getElementById('backdrop');
const gutter = document.getElementById('gutter');
const statLines = document.getElementById('stat-lines');
const statSheets = document.getElementById('stat-sheets');
const fileNameDisplay = document.getElementById('file-name-display');

function updateAll() {
    const text = editor.value || '';
    const physicalLines = text.split('\n');

    let globalAppLines = 0;
    let gutterHtml = '';
    let backdropHtml = '';
    let prevNonBlankType = null;

    physicalLines.forEach((line, idx) => {
        const isCounted = (idx >= SKIP_LINES);
        const type = categorizeLine(line, prevNonBlankType);
        if (type !== 'blank') prevNonBlankType = type;

        const width = calcLineWidth(line);
        const appSubLineCount = Math.max(1, Math.ceil(width / CHAR_THRESHOLD));
        const marker = getMarkerHtml(type);

        for (let i = 0; i < appSubLineCount; i++) {
            let label = '';
            if (isCounted) {
                globalAppLines++;
                label = globalAppLines;
            }
            const displayMarker = (i === 0) ? marker : '<span class="marker"></span>';
            gutterHtml += `<div class="gutter-line">${displayMarker} <span>${label}</span></div>`;
        }

        let lineHtml = '';
        let currentWidth = 0;
        let isOverflowing = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            currentWidth += getCharWidth(char);
            if (currentWidth > CHAR_THRESHOLD && !isOverflowing) {
                if (i > 0) lineHtml += '</span>';
                lineHtml += '<span class="overflow">';
                isOverflowing = true;
            } else if (i === 0) {
                lineHtml += '<span class="normal">';
            }
            lineHtml += escapeHtml(char);
        }
        if (line.length > 0) lineHtml += '</span>';
        backdropHtml += lineHtml + (idx < physicalLines.length - 1 ? '\n' : '');
    });

    if (text[text.length - 1] === '\n') backdropHtml += ' ';

    backdrop.innerHTML = backdropHtml;
    gutter.innerHTML = gutterHtml;
    statLines.textContent = globalAppLines;
    statSheets.textContent = (globalAppLines / 20).toFixed(2);
    
    updateSidebarCharacters();
    renderNavigator();
}

function syncScroll() {
    backdrop.scrollTop = editor.scrollTop;
    backdrop.scrollLeft = editor.scrollLeft;
    gutter.scrollTop = editor.scrollTop;
}

editor.addEventListener('input', updateAll);
editor.addEventListener('scroll', syncScroll);

/**
 * File Ops & iOS fallback
 */
const fileInput = document.getElementById('file-input');
const loadBtn = document.getElementById('load-btn');
const saveBtn = document.getElementById('save-btn');
let currentFileHandle = null;
let currentFileName = "";

loadBtn.addEventListener('click', async () => {
    if ('showOpenFilePicker' in window) {
        try {
            const [fileHandle] = await window.showOpenFilePicker({
                types: [{ description: 'Markdown File', accept: { 'text/markdown': ['.md', '.txt'] } }],
            });
            currentFileHandle = fileHandle;
            const file = await fileHandle.getFile();
            currentFileName = file.name;
            fileNameDisplay.value = currentFileName;
            const text = await file.text();
            editor.value = text.replace(/\r\n/g, '\n');
            updateAll();
            return;
        } catch (err) {
            if (err.name !== 'AbortError') fileInput.click();
            return;
        }
    }
    fileInput.click();
});

fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    currentFileHandle = null;
    currentFileName = file.name;
    fileNameDisplay.value = currentFileName;
    const reader = new FileReader();
    reader.onload = (e) => {
        editor.value = e.target.result.replace(/\r\n/g, '\n');
        updateAll();
    };
    reader.readAsText(file);
    e.target.value = ''; 
});

function fallbackSave() {
    const blob = new Blob([editor.value], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    let filename = fileNameDisplay.value.trim();
    if (!filename) filename = 'scenario.md';
    if (!filename.toLowerCase().endsWith('.md')) filename += '.md';
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

saveBtn.addEventListener('click', async () => {
    let desiredName = fileNameDisplay.value.trim();
    if (!desiredName) desiredName = 'scenario.md';
    if (!desiredName.toLowerCase().endsWith('.md')) desiredName += '.md';

    if (currentFileName && desiredName !== currentFileName) currentFileHandle = null;

    if ('showSaveFilePicker' in window) {
        try {
            if (!currentFileHandle) {
                currentFileHandle = await window.showSaveFilePicker({
                    suggestedName: desiredName,
                    types: [{ description: 'Markdown File', accept: { 'text/markdown': ['.md'] } }],
                });
            }
            const writable = await currentFileHandle.createWritable();
            await writable.write(editor.value);
            await writable.close();
            const file = await currentFileHandle.getFile();
            currentFileName = file.name;
            fileNameDisplay.value = currentFileName;
            
            const i = saveBtn.querySelector('i');
            i.className = 'ph ph-check';
            i.style.color = '#10b981';
            setTimeout(() => {
                i.className = 'ph ph-floppy-disk';
                i.style.color = '';
            }, 2000);
            return;
        } catch (err) {
            if (err.name !== 'AbortError') fallbackSave();
            return;
        }
    }
    fallbackSave();
});

/**
 * Format Buttons
 */
const fmtHBtn = document.getElementById('fmt-h-btn');
const fmtABtn = document.getElementById('fmt-a-btn');

function formatCurrentLine(prefix) {
    const text = editor.value;
    const pos = editor.selectionStart;
    let lineStart = text.lastIndexOf('\n', pos - 1) + 1;
    let lineEnd = text.indexOf('\n', pos);
    if (lineEnd === -1) lineEnd = text.length;
    const currentLine = text.substring(lineStart, lineEnd);
    const cleanLine = currentLine.replace(/^[〇　\s]+/, '');
    const newLine = prefix + cleanLine;
    editor.value = text.substring(0, lineStart) + newLine + text.substring(lineEnd);
    const newPos = lineStart + prefix.length;
    editor.setSelectionRange(newPos, newPos);
    editor.focus();
    updateAll();
}

if (fmtHBtn) fmtHBtn.addEventListener('click', () => formatCurrentLine('〇'));
if (fmtABtn) fmtABtn.addEventListener('click', () => formatCurrentLine('　　　'));

/**
 * Mobile Drawers Logic
 */
const menuBtn = document.getElementById('menu-btn');
const toolsBtn = document.getElementById('tools-btn');
const sceneNav = document.getElementById('scene-nav');
const toolsPanel = document.getElementById('tools-panel');
const closeDrawers = document.querySelectorAll('.close-drawer');

function closeAllDrawers() {
    sceneNav.classList.remove('is-open');
    toolsPanel.classList.remove('is-open');
}

menuBtn.addEventListener('click', () => {
    closeAllDrawers();
    sceneNav.classList.add('is-open');
});
toolsBtn.addEventListener('click', () => {
    closeAllDrawers();
    toolsPanel.classList.add('is-open');
});
closeDrawers.forEach(btn => btn.addEventListener('click', closeAllDrawers));

editor.addEventListener('focus', closeAllDrawers);

/**
 * Character Detection
 */
function detectCharacters(text) {
    const chars = new Set();
    const lines = text.split('\n');
    lines.forEach(line => {
        const match = line.trim().match(/^([^\s「。！？]{1,10})「/);
        if (match) chars.add(match[1]);
    });
    return Array.from(chars);
}

function updateSidebarCharacters() {
    const chars = detectCharacters(editor.value);
    const container = document.getElementById('char-chips');
    if (!container) return;
    if (chars.length === 0) {
        container.innerHTML = '<span style="font-size:0.8rem;color:#94a3b8;">※セリフが見つかりません</span>';
        return;
    }
    container.innerHTML = '';
    chars.forEach(char => {
        const chip = document.createElement('div');
        chip.className = 'chip';
        chip.textContent = char;
        chip.addEventListener('click', () => {
            document.getElementById('replace-target').value = char;
        });
        container.appendChild(chip);
    });
}

/**
 * Scene Navigator
 */
const sceneListEl = document.getElementById('scene-list');
function parseScenes(text) {
    const lines = text.split('\n');
    const scenes = [];
    let current = { title: '（ヘッダー）', lines: [], isHeader: true };
    let prevType = null;
    lines.forEach((line) => {
        const type = categorizeLine(line, prevType);
        if (type !== 'blank') prevType = type;
        if (type === 'h') {
            scenes.push(current);
            current = { title: line.trim(), lines: [line], isHeader: false };
        } else {
            current.lines.push(line);
        }
    });
    scenes.push(current);
    return scenes;
}

function renderNavigator() {
    const scenes = parseScenes(editor.value);
    sceneListEl.innerHTML = '';
    if (scenes.length === 1) {
        const empty = document.createElement('li');
        empty.style.color = '#94a3b8';
        empty.style.fontSize = '0.8rem';
        empty.textContent = '柱（〇 / 同 / INT. / EXT.）が見つかりません';
        sceneListEl.appendChild(empty);
        return;
    }
    scenes.forEach((scene, idx) => {
        if (scene.isHeader && scene.lines.length === 0) return;
        const li = document.createElement('li');
        li.className = scene.isHeader ? 'scene-item scene-header' : 'scene-item';
        li.dataset.idx = String(idx);
        li.textContent = scene.isHeader ? '■ ヘッダー（タイトル・人物表）' : scene.title;
        sceneListEl.appendChild(li);
    });
}

sceneListEl.addEventListener('click', (e) => {
    const li = e.target.closest('.scene-item');
    if (!li || li.classList.contains('scene-header')) return;
    const idx = Number(li.dataset.idx);
    if (Number.isNaN(idx)) return;
    const scenes = parseScenes(editor.value);
    const skipEmptyHeader = scenes[0].isHeader && scenes[0].lines.length === 0 && scenes.length > 1;
    let offset = 0;
    for (let i = (skipEmptyHeader ? 1 : 0); i < idx; i++) {
        offset += scenes[i].lines.join('\n').length + 1;
    }
    
    closeAllDrawers();
    editor.focus();
    editor.setSelectionRange(offset, offset);
    
    const lineHeight = 25.2; // 14px * 1.8
    const physLineNum = editor.value.substring(0, offset).split('\n').length - 1;
    editor.scrollTop = Math.max(0, physLineNum * lineHeight - editor.clientHeight / 4);
    syncScroll();
});

if (typeof Sortable !== 'undefined') {
    new Sortable(sceneListEl, {
        animation: 150,
        filter: '.scene-header',
        onEnd: (evt) => {
            if (evt.oldIndex === evt.newIndex) return;
            const scenes = parseScenes(editor.value);
            if (scenes[evt.oldIndex] && scenes[evt.oldIndex].isHeader) return;
            const [moved] = scenes.splice(evt.oldIndex, 1);
            scenes.splice(evt.newIndex, 0, moved);
            
            const skipEmptyHeader = scenes[0].isHeader && scenes[0].lines.length === 0 && scenes.length > 1;
            const target = skipEmptyHeader ? scenes.slice(1) : scenes;
            editor.value = target.map(s => s.lines.join('\n')).join('\n');
            updateAll();
        },
    });
}

// Search and Replace Logic
const replaceTarget = document.getElementById('replace-target');
const replaceNew = document.getElementById('replace-new');
const findBtn = document.getElementById('find-btn');
const executeBtn = document.getElementById('execute-replace-btn');
const previewList = document.getElementById('preview-list');

let searchMatches = [];

findBtn.addEventListener('click', () => {
    const target = replaceTarget.value;
    if (!target) return;
    const text = editor.value;
    searchMatches = [];
    previewList.innerHTML = '';
    
    let index = text.indexOf(target);
    while (index !== -1) {
        searchMatches.push({ start: index, end: index + target.length, target: target, selected: true });
        index = text.indexOf(target, index + target.length);
    }
    
    if (searchMatches.length === 0) {
        previewList.innerHTML = '<div style="font-size:0.8rem;color:#94a3b8;">見つかりませんでした</div>';
        executeBtn.disabled = true;
        return;
    }
    executeBtn.disabled = false;
    
    searchMatches.forEach(match => {
        const item = document.createElement('div');
        item.className = 'preview-item';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        cb.addEventListener('change', e => match.selected = e.target.checked);
        
        const cStart = Math.max(0, match.start - 8);
        const cEnd = Math.min(text.length, match.end + 8);
        const snippet = text.substring(cStart, cEnd).replace(/\n/g, '↵');
        const relStart = match.start - cStart;
        
        const html = escapeHtml(snippet.substring(0, relStart)) +
                     '<strong>' + escapeHtml(target) + '</strong>' +
                     escapeHtml(snippet.substring(relStart + target.length));
                     
        const textDiv = document.createElement('div');
        textDiv.innerHTML = html;
        item.appendChild(cb);
        item.appendChild(textDiv);
        previewList.appendChild(item);
    });
});

executeBtn.addEventListener('click', () => {
    const newStr = replaceNew.value;
    if (searchMatches.length === 0) return;
    
    let text = editor.value;
    const cursorPos = editor.selectionStart;
    let cursorOffset = 0;
    
    for (let i = searchMatches.length - 1; i >= 0; i--) {
        const match = searchMatches[i];
        if (match.selected) {
            text = text.substring(0, match.start) + newStr + text.substring(match.end);
            if (match.start < cursorPos) {
                cursorOffset += (newStr.length - match.target.length);
            }
        }
    }
    
    editor.value = text;
    updateAll();
    const newCursorPos = Math.max(0, cursorPos + cursorOffset);
    editor.setSelectionRange(newCursorPos, newCursorPos);
    
    searchMatches = [];
    previewList.innerHTML = '<div style="font-size:0.8rem;color:#94a3b8;">完了</div>';
    executeBtn.disabled = true;
});

// Init
updateAll();
