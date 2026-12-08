import { useCallback, useEffect, useRef, useState } from "react";

export type SimulatorStepId =
  | "welcome_led"
  | "first_bid"
  | "tab_obs"
  | "tab_team"
  | "lot_sold";

export interface SimulatorBrief {
  id: SimulatorStepId;
  label: string;
  text: string;
}

export const SIMULATOR_BRIEFS: Record<SimulatorStepId, SimulatorBrief> = {
  welcome_led: {
    id: "welcome_led",
    label: "Venue LED Wall",
    text: "Welcome to BidWar. On the left is the live venue LED wall; on the right is the Operator Desk controlling the auction.",
  },
  first_bid: {
    id: "first_bid",
    label: "Live Bidding",
    text: "Bid placed! Notice how the hammer timer resets instantly—watch a rival team counter-bid in real time.",
  },
  tab_obs: {
    id: "tab_obs",
    label: "OBS Broadcast",
    text: "This is the OBS Live Stream overlay—your YouTube or Facebook camera feed gets clean TV-style lower-thirds automatically.",
  },
  tab_team: {
    id: "tab_team",
    label: "Team Owner App",
    text: "Team owners bid from their own phone or tablet with live purse protection so no team can ever overbid.",
  },
  lot_sold: {
    id: "lot_sold",
    label: "Hammer Down",
    text: "Sold! Every connected screen celebrates together, the team's purse updates, and the player joins their squad.",
  },
};

export function useSimulatorVoiceGuide(isOpen: boolean) {
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [activeBrief, setActiveBrief] = useState<SimulatorBrief>(SIMULATOR_BRIEFS.welcome_led);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const playedStepsRef = useRef<Set<SimulatorStepId>>(new Set());

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech synthesis errors
      }
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.03;
        utterance.pitch = 1.0;
        utterance.volume = 0.92;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [voiceEnabled],
  );

  const triggerBrief = useCallback(
    (stepId: SimulatorStepId, forceReplay = false) => {
      const brief = SIMULATOR_BRIEFS[stepId];
      setActiveBrief(brief);

      if (!isOpen) return;
      if (!forceReplay && playedStepsRef.current.has(stepId)) return;

      playedStepsRef.current.add(stepId);
      if (voiceEnabled) {
        speakText(brief.text);
      }
    },
    [isOpen, speakText, voiceEnabled],
  );

  const toggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopSpeech();
      } else {
        // Replay the current brief when unmuting so the user gets immediate feedback
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(activeBrief.text);
            utterance.rate = 1.03;
            utterance.onstart = () => setIsSpeaking(true);
            utterance.onend = () => setIsSpeaking(false);
            utterance.onerror = () => setIsSpeaking(false);
            window.speechSynthesis.speak(utterance);
          } catch {
            // ignore
          }
        }
      }
      return next;
    });
  }, [activeBrief.text, stopSpeech]);

  const resetVoiceGuide = useCallback(() => {
    playedStepsRef.current.clear();
    stopSpeech();
    setActiveBrief(SIMULATOR_BRIEFS.welcome_led);
  }, [stopSpeech]);

  useEffect(() => {
    if (!isOpen) {
      stopSpeech();
    }
    return () => {
      stopSpeech();
    };
  }, [isOpen, stopSpeech]);

  return {
    voiceEnabled,
    isSpeaking,
    activeBrief,
    triggerBrief,
    toggleVoice,
    resetVoiceGuide,
    stopSpeech,
  };
}
