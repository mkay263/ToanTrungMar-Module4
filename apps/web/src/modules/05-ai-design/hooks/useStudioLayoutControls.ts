'use client';

import type React from 'react';
import { useEffect, useRef, useState } from 'react';

export function useStudioLayoutControls() {
  const workspaceBodyRef = useRef<HTMLDivElement>(null);
  const [mobilePane, setMobilePane] = useState<'projects' | 'canvas' | 'assistant'>('canvas');
  // Bật/tắt Cột combo Dự án & Hình ảnh công trình (chia layout, không che màn hình)
  const [showProjectsPanel, setShowProjectsPanel] = useState<boolean>(false);
  const [sidebarActiveTab, setSidebarActiveTab] = useState<'projects' | 'photos'>('projects');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setShowProjectsPanel(window.localStorage.getItem('m05.showProjectsPanel') === '1');
    const savedTab = window.localStorage.getItem('m05.sidebarActiveTab') as 'projects' | 'photos' | null;
    if (savedTab === 'projects' || savedTab === 'photos') {
      setSidebarActiveTab(savedTab);
    }
  }, []);

  const toggleProjectsPanel = () => {
    setShowProjectsPanel((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('m05.showProjectsPanel', next ? '1' : '0');
      }
      return next;
    });
  };

  const changeSidebarTab = (tab: 'projects' | 'photos') => {
    setSidebarActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('m05.sidebarActiveTab', tab);
    }
  };

  // Dynamic Draggable Resizer for AI Chat vs Design Canvas (spacious 460px default, 1-click Wide 580px)
  const [chatPanelWidth, setChatPanelWidth] = useState<number>(460);
  const [isResizingChat, setIsResizingChat] = useState<boolean>(false);
  const isResizingChatRef = useRef(false);
  const startResizeXRef = useRef(0);
  const startChatWidthRef = useRef(460);

  // Canvas Viewport Enhancements: Collapsible Version History & Fill/Cover Mode
  const [collapseVersionHistory, setCollapseVersionHistory] = useState<boolean>(true);
  const [showVersionDetails, setShowVersionDetails] = useState<boolean>(false);
  const [imageFitMode, setImageFitMode] = useState<'cover' | 'contain'>('contain');
  const [showPromptMenu, setShowPromptMenu] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem('m05.chatPanelWidth');
    if (saved) {
      const parsed = Number(saved);
      if (parsed >= 380 && parsed <= 850) {
        setChatPanelWidth(parsed);
        startChatWidthRef.current = parsed;
      }
    }
  }, []);

  const toggleWideChatPanel = () => {
    const nextWidth = chatPanelWidth >= 540 ? 460 : 580;
    setChatPanelWidth(nextWidth);
    startChatWidthRef.current = nextWidth;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('m05.chatPanelWidth', String(nextWidth));
    }
  };

  const handleStartChatResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingChatRef.current = true;
    startResizeXRef.current = e.clientX;
    startChatWidthRef.current = chatPanelWidth;
    setIsResizingChat(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingChatRef.current) return;
      const deltaX = startResizeXRef.current - moveEvent.clientX;
      const bodyWidth = workspaceBodyRef.current?.clientWidth || window.innerWidth;
      const leftColWidth = showProjectsPanel ? 335 : 0;
      const maxAllowed = Math.max(380, Math.min(850, bodyWidth - leftColWidth - 400));
      const newWidth = Math.round(Math.min(Math.max(startChatWidthRef.current + deltaX, 320), maxAllowed));
      setChatPanelWidth(newWidth);
    };

    const onMouseUp = () => {
      if (isResizingChatRef.current) {
        isResizingChatRef.current = false;
        setIsResizingChat(false);
        setChatPanelWidth((latest) => {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('m05.chatPanelWidth', String(latest));
          }
          return latest;
        });
      }
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.removeProperty('cursor');
      document.body.style.removeProperty('user-select');
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };


  return {
    workspaceBodyRef,
    mobilePane,
    setMobilePane,
    showProjectsPanel,
    setShowProjectsPanel,
    sidebarActiveTab,
    setSidebarActiveTab,
    toggleProjectsPanel,
    changeSidebarTab,
    chatPanelWidth,
    setChatPanelWidth,
    isResizingChat,
    collapseVersionHistory,
    setCollapseVersionHistory,
    showVersionDetails,
    setShowVersionDetails,
    imageFitMode,
    setImageFitMode,
    showPromptMenu,
    setShowPromptMenu,
    toggleWideChatPanel,
    handleStartChatResize,
  };
}
