import {Window} from 'happy-dom';

// Install a fresh happy-dom document as the global environment.
// Each test file runs in its own process under `node --test`, so globals are isolated.
export function setupDom(html=''){
 const window=new Window({url:'http://localhost/'});
 if(html)window.document.body.innerHTML=html;
 globalThis.window=window;
 globalThis.document=window.document;
 Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true});
 globalThis.HTMLElement=window.HTMLElement;
 globalThis.Event=window.Event;
 globalThis.KeyboardEvent=window.KeyboardEvent;
 globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(Date.now()),0);
 globalThis.cancelAnimationFrame=id=>clearTimeout(id);
 return window;
}
