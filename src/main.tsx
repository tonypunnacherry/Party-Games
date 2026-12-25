/// <reference types="vite-plugin-pwa/client" />

import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './style.css';

registerSW({ immediate: true });

const appRoot = document.getElementById('app')!;
const answerToken = /^#a=(.+)$/.exec(window.location.hash)?.[1];

if (answerToken) {
  if (typeof BroadcastChannel === 'undefined') {
    showAnswerHandoffMessage('This browser cannot pass the reply to another tab. Return to the host tab and scan this link there.');
  } else {
    const channel = new BroadcastChannel('party-games-answer-handoff');
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let attempts = 0;
    const sendAnswer = () => {
      attempts += 1;
      channel.postMessage({ type: 'answer-link', id, url: window.location.href });
      if (attempts >= 24) {
        window.clearInterval(retryTimer);
        showAnswerHandoffMessage('No active host tab responded. Keep the host room open, then scan or open this reply link again.');
        channel.close();
      }
    };
    const retryTimer = window.setInterval(sendAnswer, 250);
    channel.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (
        typeof event.data !== 'object' ||
        event.data === null ||
        !('type' in event.data) ||
        event.data.type !== 'answer-link-result' ||
        !('id' in event.data) ||
        event.data.id !== id ||
        !('accepted' in event.data) ||
        typeof event.data.accepted !== 'boolean'
      ) return;

      window.clearInterval(retryTimer);
      channel.close();
      showAnswerHandoffMessage(event.data.accepted
        ? 'The reply was sent to the open host tab. Switch back to that tab to continue the connection.'
        : 'The active host could not accept this reply. Return to the host tab and retry with its current invite.');
    });
    sendAnswer();
  }
} else {
  render(<App />, appRoot);
}

function showAnswerHandoffMessage(message: string): void {
  appRoot.textContent = message;
  appRoot.setAttribute('role', 'status');
}
