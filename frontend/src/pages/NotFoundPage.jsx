import { Link } from 'react-router'
import { button, container, StateCard, stateText } from '../components/ui'

export default function NotFoundPage() {
  return (
    <div className={container(true)}>
      <StateCard className="mt-12 animate-rise" title="Page not found">
        <p className={stateText}>There is nothing at this address. Head back to the shows.</p>
        <Link to="/" className={button()}>Browse shows</Link>
      </StateCard>
    </div>
  )
}
