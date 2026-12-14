/**
 * Global window file drag-and-drop overlay controller for database/CSV migration.
 */

export function bindGlobalFileDrop({ overlayEl, isDisabled = () => false, onFileDrop } = {}) {
  if (typeof window === 'undefined') return () => {};
  let dragCounter = 0;

  const setOverlayVisible = (visible) => {
    if (overlayEl) {
      overlayEl.style.display = visible ? 'flex' : 'none';
    }
  };

  const onDragEnter = (e) => {
    if (isDisabled()) return;
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
      dragCounter++;
      setOverlayVisible(true);
    }
  };

  const onDragOver = (e) => {
    if (isDisabled()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = () => {
    if (isDisabled()) return;
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      setOverlayVisible(false);
    }
  };

  const onDrop = (e) => {
    if (isDisabled()) return;
    e.preventDefault();
    dragCounter = 0;
    setOverlayVisible(false);
    if (e.dataTransfer?.files?.length > 0) {
      onFileDrop?.(e.dataTransfer.files[0]);
    }
  };

  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);

  return () => {
    window.removeEventListener('dragenter', onDragEnter);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('dragleave', onDragLeave);
    window.removeEventListener('drop', onDrop);
  };
}
