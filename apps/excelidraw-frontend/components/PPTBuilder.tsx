"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { Crop, Download, Trash2 } from "lucide-react";
import axios from "axios";
import { HTTP_BACKEND } from "@/config";
import { SidePanel } from "./SidePanel";

export interface Slide {
    id: string;
    /** A picture of the area, as a data URL. */
    image: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    elements: any[];
    pencilImage: string | null;
    width: number;
    height: number;
    bgColor: string;
}

/** Turns areas of the board into a PowerPoint file. */
export function PPTBuilder({ isOpen, onClose, capturing, onCaptureRequest, slides, onDeleteSlide }: {
    isOpen: boolean;
    onClose: () => void;
    /** Whether dragging on the board now makes a slide. */
    capturing: boolean;
    onCaptureRequest: () => void;
    slides: Slide[];
    onDeleteSlide: (id: string) => void;
}) {
    const { getToken } = useAuth();
    const [generating, setGenerating] = useState(false);
    const [failed, setFailed] = useState(false);

    const generate = async () => {
        setGenerating(true);
        setFailed(false);
        try {
            const token = await getToken();
            const { data } = await axios.post(`${HTTP_BACKEND}/generate-ppt`, {
                slides: slides.map(({ image, elements, pencilImage, width, height, bgColor }) => ({ image, elements, pencilImage, width, height, bgColor }))
            }, { responseType: "arraybuffer", headers: { Authorization: `Bearer ${token}` } });
            const url = URL.createObjectURL(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "quickdraw-slides.pptx";
            link.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error("Failed to generate PPT", e);
            setFailed(true);
        } finally {
            setGenerating(false);
        }
    };

    return (
        <SidePanel title="Slides" open={isOpen} onClose={onClose}>
            <ol className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                {slides.length === 0 && <li className="text-[15px] text-muted">Each slide is an area of the board. Choose Capture area, then drag over what the slide should show.</li>}
                {slides.map((slide, i) => (
                    <li key={slide.id}>
                        <p className="flex items-center justify-between text-sm font-semibold">
                            Slide {i + 1}
                            <button type="button" title={`Delete slide ${i + 1}`} aria-label={`Delete slide ${i + 1}`} onClick={() => onDeleteSlide(slide.id)} className="rm-icon text-warn"><Trash2 /></button>
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={slide.image} alt={`Slide ${i + 1}`} className="h-36 w-full border border-line object-contain" style={{ background: slide.bgColor }} />
                    </li>
                ))}
            </ol>
            <div className="grid shrink-0 gap-2 border-t border-line p-3">
                {capturing && <p role="status" className="text-sm text-marigold">Drag over an area of the board to add it.</p>}
                {failed && <p role="alert" className="text-sm text-warn">The file could not be made. Try again.</p>}
                <button type="button" aria-pressed={capturing} onClick={onCaptureRequest} className="rm-btn"><Crop />Capture area</button>
                <button type="button" disabled={slides.length === 0 || generating} onClick={generate} className="rm-btn rm-btn-main"><Download />{generating ? "Making the file" : "Download PowerPoint"}</button>
            </div>
        </SidePanel>
    );
}
