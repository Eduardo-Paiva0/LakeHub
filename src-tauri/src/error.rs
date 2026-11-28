// Tipo único de erro do backend: converte erros de banco, disco e segurança em mensagens legíveis para o frontend.
use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Erro no banco de dados: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("Erro de sistema de arquivos: {0}")]
    Io(#[from] std::io::Error),

    #[error("Proteção de segurança: {0}")]
    Safety(String),

    #[error("Recurso não encontrado: {0}")]
    NotFound(String),

    #[error("Entrada inválida: {0}")]
    InvalidInput(String),

    #[error("{0}")]
    Other(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
