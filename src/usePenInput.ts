import { useEffect, useRef, useState } from "react";
import { isTextField, typeInto } from "./HandPad.tsx";

// Ask is a native Scribble target. The optional transcription pad is for other fields only.
export function usePenInput() {
  const [penField, setPenField] = useState<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const askBox = useRef<HTMLInputElement>(null);
  const [pencilRequest, setPencilRequest] = useState(false);

  useEffect(() => {
    let lastPen = false;
    const down = (e: PointerEvent) => {
      lastPen = e.pointerType === "pen";
      // Never cancel a Pencil event on the input: Safari owns the strokes and caret.
      setPencilRequest(lastPen && e.target === askBox.current);
      if (e.target === askBox.current) setPenField(null);
    };
    const openPad = (target: EventTarget | null) => {
      if (target !== askBox.current && isTextField(target)) setPenField(target);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === "pen") openPad(e.target);
    };
    const focus = (e: FocusEvent) => {
      if (e.target === askBox.current) setPenField(null);
      else if (lastPen) openPad(e.target);
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("focusin", focus);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("focusin", focus);
    };
  }, []);

  const closePad = () => setPenField(null);
  const insertPenText = (text: string) => {
    if (penField && !typeInto(penField, text)) setPenField(null);
  };
  const submitPenField = () => {
    if (!penField) return;
    const field = penField;
    if (field.form) field.form.requestSubmit();
    else field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    setPenField(null);
  };

  return {
    askBox,
    pencilRequest,
    clearPencilRequest: () => setPencilRequest(false),
    penField,
    closePad,
    insertPenText,
    submitPenField,
  };
}
