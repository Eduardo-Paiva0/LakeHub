# LakeHub

Aplicativo desktop ultraleve, rápido e 100% offline para Windows, reunindo em um só lugar **rotina diária em post-its**, **rotina semanal fixa**, **atalhos de programas**, **organizador inteligente de pastas** e **limpeza segura de disco com suporte a múltiplas partições**.

---

## Baixar e usar (Windows)

Não precisa instalar Node.js, Rust nem abrir terminal. Escolha uma das opções abaixo na aba **[Releases](https://github.com/Eduardo-Paiva0/LakeHub/releases/latest)**:

- **[Baixar `LakeHub_0.1.0_x64-setup.exe` (3,99 MB)](https://github.com/Eduardo-Paiva0/LakeHub/releases/latest/download/LakeHub_0.1.0_x64-setup.exe)** *(Recomendado)* — instalador único para Windows (não exige administrador, cria atalho no Menu Iniciar e já abre o app pronto).
- **[Baixar `LakeHub-0.1.0-Windows-Portable.zip` (4,35 MB)](https://github.com/Eduardo-Paiva0/LakeHub/releases/latest/download/LakeHub-0.1.0-Windows-Portable.zip)** — versão portátil sem instalação: basta extrair e dar dois cliques em `LakeHub.exe` (mantendo `WebView2Loader.dll` na mesma pasta).

> Requisito: Windows 10 ou Windows 11 (usa o WebView2 já nativo do sistema).

---

## Funcionalidades

- **Hoje (Quadro de Post-its & Rotina Semanal):**
  - Quadro interativo de post-its arrastáveis e redimensionáveis com fonte manuscrita (`Feltpen`), cores personalizáveis e modo lista opcional.
  - Rotina semanal fixa (`SEG` a `DOM`) com blocos recorrentes e duplicação de dias inteiros.
  - Mini timer de foco (Pomodoro) vinculado à tarefa ativa.
- **Atalhos:**
  - Lançador rápido de programas, pastas e sites com busca (`Ctrl+K`) e suporte a logos próprias na pasta `app-logos/`.
- **Organizador Inteligente:**
  - Escolha manualmente pastas em qualquer partição (`C:`, `D:`, `E:`...), simule antes de mover (**Preview obrigatório**), renomeie conflitos automaticamente sem sobrescrever nada e desfaça qualquer execução (**Histórico + Desfazer**).
  - Pastas críticas do Windows são bloqueadas no backend por segurança.
- **Limpeza Segura & Múltiplas Partições:**
  - Detecta automaticamente todas as partições do PC com seletor rápido na barra lateral, na Limpeza e no Organizador.
  - Analisa `%TEMP%` / temporários da partição, instaladores antigos, arquivos antigos e pastas vazias, enviando por padrão para a **Lixeira do Windows**.
  - Lembrete discreto na barra lateral quando `2 GB` ou mais puderem ser liberados.
- **Temas Editáveis:**
  - Presets prontos (*Dark Place*, *Bright Falls*, *Cauldron Lake*), editor de cores em tempo real, controle de desfoque/opacidade, escolha de fontes e **Modo Performance**.

---

## Stack Técnica

- **Backend:** Tauri v2 + Rust + SQLite local (`rusqlite` embutido em modo WAL)
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Zustand + Vite 6

---

## Compilar a partir do código-fonte

Pré-requisitos: Node.js 18+ e Rust (`x86_64-pc-windows-gnu` ou `msvc`).

```powershell
# Instalar dependências do frontend
npm install

# Rodar em modo desenvolvimento
.\dev.ps1

# Gerar executável standalone otimizado (LakeHub.exe)
.\build-exe.ps1
```

Para rodar os testes automatizados do backend:

```powershell
cargo test --manifest-path src-tauri\Cargo.toml
```
