import React from 'react'
import ReactDOM from 'react-dom/client'
import { initArmoryCatalog } from '../shared/armory/armoryCatalog'
import { initHeroSets } from '../shared/armory/heroSets'
import { App } from './App'
import './index.css'

async function bootstrap() {
  if (window.skinforge && typeof window.skinforge.getCatalogData === 'function') {
    try {
      const catalog = await window.skinforge.getCatalogData()
      initArmoryCatalog(catalog.heroes, catalog.other)
      initHeroSets(catalog.reconnectRules, catalog.setExcludedItems)
    } catch (err) {
      console.error('[Bootstrap] Failed to load catalog data via IPC:', err)
    }
  }

  const rootElement = document.getElementById('root')
  if (rootElement) {
    const root = ReactDOM.createRoot(rootElement)
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    )
  }
}

void bootstrap()
