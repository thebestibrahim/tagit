"use client";

import dynamic from "next/dynamic";

// The editor touches the DOM as it loads, so it never renders on the server.
const Loading = () => <div className="td-loading" aria-label="Loading document" />;
export const EditorLoader = dynamic(() => import("./editor").then((m) => m.Editor), { ssr: false, loading: Loading });
export const ReaderLoader = dynamic(() => import("./reader").then((m) => m.Reader), { ssr: false, loading: Loading });
