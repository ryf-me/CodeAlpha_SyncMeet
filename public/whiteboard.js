// Wait for the DOM to load
document.addEventListener("DOMContentLoaded", () => {
    const canvas = document.getElementById('whiteboard');
    if (!canvas) return; // Only run on room.html

    const ctx = canvas.getContext('2d');
    const colorPicker = document.getElementById('color-picker');
    const brushSize = document.getElementById('brush-size');
    const eraserBtn = document.getElementById('eraser-btn');
    const drawToolBtn = document.getElementById('draw-tool-btn');
    const textToolBtn = document.getElementById('text-tool-btn');
    const fontFamilySelect = document.getElementById('font-family');
    const clearBtn = document.getElementById('clear-board-btn');
    const saveBtn = document.getElementById('save-board-btn');
    const whiteboardWrapper = document.getElementById('whiteboard-wrapper');
    
    // Setup floating input for text tool
    const textInputContainer = document.createElement('div');
    textInputContainer.style.position = 'absolute';
    textInputContainer.style.display = 'none';
    textInputContainer.style.zIndex = '1000';
    const floatingInput = document.createElement('input');
    floatingInput.type = 'text';
    floatingInput.style.background = 'transparent';
    floatingInput.style.border = '1px dashed var(--accent)';
    floatingInput.style.outline = 'none';
    floatingInput.style.margin = '0';
    floatingInput.style.padding = '2px';
    textInputContainer.appendChild(floatingInput);
    whiteboardWrapper.appendChild(textInputContainer);
    
    let isDrawing = false;
    let current = {
        color: 'black',
        size: 2,
        mode: 'draw', // 'draw', 'erase', 'text'
        font: 'Arial'
    };

    // Make the canvas fill its container
    function onResize() {
        // Need to save canvas data before resize to not lose drawing
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        canvas.width = canvas.parentElement.clientWidth;
        canvas.height = canvas.parentElement.clientHeight;
        ctx.putImageData(imgData, 0, 0);
    }
    
    // Initial size
    setTimeout(() => {
        canvas.width = canvas.parentElement.clientWidth || 800;
        canvas.height = canvas.parentElement.clientHeight || 600;
    }, 100);

    window.addEventListener('resize', onResize, false);

    colorPicker.addEventListener('change', (e) => {
        current.color = e.target.value;
    });

    brushSize.addEventListener('input', (e) => {
        current.size = e.target.value;
    });

    function setMode(mode) {
        current.mode = mode;
        drawToolBtn.style.backgroundColor = 'var(--border)';
        eraserBtn.style.backgroundColor = 'var(--border)';
        textToolBtn.style.backgroundColor = 'var(--border)';
        
        if (mode === 'draw') drawToolBtn.style.backgroundColor = 'var(--accent)';
        if (mode === 'erase') eraserBtn.style.backgroundColor = 'var(--accent)';
        if (mode === 'text') textToolBtn.style.backgroundColor = 'var(--accent)';
        
        if (mode !== 'text' && textInputContainer.style.display !== 'none') {
            finalizeText();
        }
    }

    drawToolBtn.addEventListener('click', () => setMode('draw'));
    eraserBtn.addEventListener('click', () => setMode('erase'));
    textToolBtn.addEventListener('click', () => setMode('text'));

    fontFamilySelect.addEventListener('change', (e) => {
        current.font = e.target.value;
        if (textInputContainer.style.display !== 'none') {
            floatingInput.style.fontFamily = current.font;
            floatingInput.focus();
        }
    });

    saveBtn.addEventListener('click', () => {
        // Create a temporary canvas to draw a white background, otherwise PNG is transparent
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tCtx = tempCanvas.getContext('2d');
        tCtx.fillStyle = '#ffffff';
        tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
        tCtx.drawImage(canvas, 0, 0);

        const link = document.createElement('a');
        link.download = `syncmeet-whiteboard-${new Date().toISOString().slice(0,10)}.png`;
        link.href = tempCanvas.toDataURL('image/png');
        link.click();
    });

    function drawLine(x0, y0, x1, y1, color, size, isEraser, emit) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        
        ctx.strokeStyle = color;
        ctx.lineWidth = size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        if (isEraser) {
            ctx.globalCompositeOperation = "destination-out";
            ctx.strokeStyle = "rgba(0,0,0,1)";
        } else {
            ctx.globalCompositeOperation = "source-over";
        }

        ctx.stroke();
        ctx.closePath();
        
        ctx.globalCompositeOperation = "source-over";

        if (!emit) { return; }
        const w = canvas.width;
        const h = canvas.height;

        // Emit via global socket if it exists
        if (window.socket) {
            window.socket.emit('draw', {
                x0: x0 / w,
                y0: y0 / h,
                x1: x1 / w,
                y1: y1 / h,
                color: color,
                size: size,
                isEraser: isEraser
            });
        }
    }

    let textPos = { x: 0, y: 0 };
    
    function finalizeText() {
        if (textInputContainer.style.display === 'none') return;
        const text = floatingInput.value.trim();
        textInputContainer.style.display = 'none';
        
        if (text) {
            drawText(textPos.x, textPos.y, text, current.color, current.size, current.font, true);
        }
    }

    floatingInput.addEventListener('blur', finalizeText);
    floatingInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            finalizeText();
        }
    });

    function drawText(x, y, text, color, size, font, emit) {
        const fontSize = size * 2 + 12;
        ctx.font = `${fontSize}px ${font}`;
        ctx.fillStyle = color;
        ctx.textBaseline = 'top';
        ctx.globalCompositeOperation = "source-over";
        ctx.fillText(text, x, y);

        if (!emit) { return; }
        const w = canvas.width;
        const h = canvas.height;

        if (window.socket) {
            window.socket.emit('draw', {
                type: 'text',
                x: x / w,
                y: y / h,
                text: text,
                color: color,
                size: size,
                font: font
            });
        }
    }

    function onMouseDown(e) {
        if (current.mode === 'text') {
            if (textInputContainer.style.display !== 'none') {
                finalizeText();
                return;
            }
            
            const rect = canvas.getBoundingClientRect();
            textPos.x = e.clientX - rect.left;
            textPos.y = e.clientY - rect.top;
            
            textInputContainer.style.left = `${textPos.x}px`;
            textInputContainer.style.top = `${textPos.y}px`;
            textInputContainer.style.display = 'block';
            
            const fontSize = current.size * 2 + 12;
            floatingInput.style.color = current.color;
            floatingInput.style.font = `${fontSize}px ${current.font}`;
            floatingInput.value = '';
            setTimeout(() => floatingInput.focus(), 0);
            return;
        }

        if (textInputContainer.style.display !== 'none') {
            finalizeText();
        }

        isDrawing = true;
        const rect = canvas.getBoundingClientRect();
        current.x = e.clientX - rect.left;
        current.y = e.clientY - rect.top;
    }

    function onMouseUp(e) {
        if (!isDrawing) { return; }
        isDrawing = false;
        const rect = canvas.getBoundingClientRect();
        drawLine(current.x, current.y, e.clientX - rect.left, e.clientY - rect.top, current.color, current.size, current.mode === 'erase', true);
    }

    function onMouseMove(e) {
        if (!isDrawing) { return; }
        const rect = canvas.getBoundingClientRect();
        drawLine(current.x, current.y, e.clientX - rect.left, e.clientY - rect.top, current.color, current.size, current.mode === 'erase', true);
        current.x = e.clientX - rect.left;
        current.y = e.clientY - rect.top;
    }

    // Event listeners
    canvas.addEventListener('mousedown', onMouseDown, false);
    canvas.addEventListener('mouseup', onMouseUp, false);
    canvas.addEventListener('mouseout', onMouseUp, false);
    canvas.addEventListener('mousemove', onMouseMove, false);

    clearBtn.addEventListener('click', () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (window.socket) {
            window.socket.emit('clear-board');
        }
    });

    // Expose drawing functions to window so app.js can hook up socket events
    window.whiteboard = {
        onRemoteDraw: (data) => {
            const w = canvas.width;
            const h = canvas.height;
            if (data.type === 'text') {
                drawText(data.x * w, data.y * h, data.text, data.color, data.size, data.font, false);
            } else {
                drawLine(data.x0 * w, data.y0 * h, data.x1 * w, data.y1 * h, data.color, data.size, data.isEraser, false);
            }
        },
        onRemoteClear: () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    };
});
