import { Search } from 'lucide-react'
import { useNavigate } from 'react-router'
import { IconButton } from '../../components/ui'

/** The magnifier at the top of the screens, on the phone. On the computer the search is in the menu, and on Ctrl+K. */
export function SearchButton() {
  const navigate = useNavigate()
  return (
    <IconButton label="Procurar" className="lg:hidden" onClick={() => navigate('/busca')}>
      <Search size={19} />
    </IconButton>
  )
}
