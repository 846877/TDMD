import { Component, type ReactNode } from "react";

/**
 * Filet de sécurité : si un écran plante, on affiche l'erreur et un bouton pour revenir,
 * au lieu d'un écran tout noir.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("TDMD :", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="tab placeholder crash">
        <h3>Oups, cet écran a planté</h3>
        <p>Envoie-moi ce message pour que je corrige :</p>
        <pre>{this.state.error.message}</pre>
        <button className="cta" onClick={() => { this.setState({ error: null }); this.props.onReset(); }}>Revenir à l'accueil</button>
      </div>
    );
  }
}
