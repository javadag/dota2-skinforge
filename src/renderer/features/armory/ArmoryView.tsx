import CatalogSidebar from './CatalogSidebar'
import LoadoutPanel from './LoadoutPanel'

const ArmoryView = () => (
  <section id="tabHeroes" className="flex-1 h-full flex overflow-hidden">
    <CatalogSidebar />
    <LoadoutPanel />
  </section>
)

export default ArmoryView
