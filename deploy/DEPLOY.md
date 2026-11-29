# Deploy na Oracle Cloud (VM gratuita)

Guia de como o sistema está publicado e de como subir/atualizar. **Nenhuma senha fica neste arquivo**:
os valores reais ficam só nos `.env` da VM (que não vão para o git).

## Como está montado

- **VM:** Oracle Cloud, região São Paulo, formato `VM.Standard.E2.1.Micro` (1 OCPU, 1 GB de RAM, Always Free), Ubuntu 20.04.
  - A Ampere `A1.Flex` (mais forte, também gratuita) estava sem capacidade na região na hora da criação. Se liberar, dá para migrar sem mudar o projeto.
- **IP público:** `163.176.76.93` (ephemeral: não muda enquanto a VM existir).
- **Domínio:** `miguelchaveiro.duckdns.org` (DuckDNS, gratuito, apontando para o IP acima).
- **Swap:** `/swapfile` de 2 GB (rede de segurança para picos de memória; acompanhe com `free -h`).

```
Cliente → https://miguelchaveiro.duckdns.org (80/443)
            → Caddy (HTTPS automático, Let's Encrypt)
                → frontend (nginx + Angular)  ── /api ──→ backend (Spring Boot)
                                                              → db (PostgreSQL 16, volume keychain-db)
```

- Só o **Caddy** fica exposto (portas 80 e 443). Frontend, backend e banco ficam na rede interna do Docker.
- A VM é pequena demais para compilar Java/Angular: as imagens são compiladas no **GitHub Actions**
  (`.github/workflows/docker.yml`) a cada push na `main` e publicadas em `ghcr.io/leo-gsilva/keychain-backend`
  e `ghcr.io/leo-gsilva/keychain-frontend` (pacotes públicos). A VM só baixa.

## Arquivos de deploy (pasta `deploy/`)

| Arquivo | Para quê |
|---|---|
| `docker-compose.yml` | Base: banco, backend e frontend (também serve para rodar com build local) |
| `docker-compose.vm.yml` | VM de 1 GB: usa as imagens prontas do GitHub e limita memória (Java e Postgres enxutos) |
| `docker-compose.https.yml` | Caddy na frente com HTTPS automático |
| `Caddyfile` | Configuração do Caddy (domínio vem de `DOMAIN`) |
| `.env.example` | Modelo do `deploy/.env` |
| `../backend/.env.example` | Modelo do `backend/.env` |

## Variáveis

**`deploy/.env`**

| Variável | Valor na VM | Observação |
|---|---|---|
| `DB_NAME` / `DB_USER` | `keychain` | |
| `DB_PASSWORD` | senha forte (`openssl rand -hex 24`) | Definir **antes da primeira subida**: o Postgres grava a senha ao criar o banco |
| `BACKEND_PORT` | `5432` | Só escuta em `127.0.0.1` (dentro da VM) |
| `FRONTEND_PORT` | `127.0.0.1:8080` | Com HTTPS o frontend fica escondido atrás do Caddy. Sem HTTPS seria `80` |
| `API_URL` | `/api` | O navegador chama o próprio domínio; o nginx repassa para o backend |
| `CORS_ORIGINS` | `https://miguelchaveiro.duckdns.org` | O endereço que aparece no navegador do cliente (com `https://`) |
| `DOMAIN` | `miguelchaveiro.duckdns.org` | Sem `https://` |

**`backend/.env`**: `JWT_SECRET` (`openssl rand -base64 48`), `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
`ADMIN_CPF`, `DEMO_SEED` e, opcionalmente, `MAIL_*` (e-mail de confirmação de agendamento; Gmail usa
`smtp.gmail.com`/`587` e uma *senha de app*). As linhas `DB_*` podem ficar vazias: o compose usa o banco do contêiner.

> Use só letras e números nas senhas dos `.env` (símbolos como `$ # " '` atrapalham a leitura pelo Docker).

## Oracle Cloud: o que foi configurado

1. Instância com VCN nova `keychain-vcn` e subnet pública `keychain-subnet` (`10.0.0.0/24`).
2. IP público adicionado depois da criação: instância → VNIC `keychain` → *IP administration* → ⋯ do IP privado → *Edit* → *Ephemeral public IP*.
3. **Security List** (`Default Security List for keychain-vcn`) → *Ingress Rules*: TCP **22** (já vem), **80** e **443** de `0.0.0.0/0`.
4. Firewall do Ubuntu (a Oracle bloqueia por padrão):
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
5. A chave SSH privada (`.key`) foi baixada na criação e fica **fora do projeto** (ex.: `C:\Users\<você>\.ssh\`).

## Do zero (VM nova)

```bash
# Entrar (PowerShell no PC)
icacls "C:\Users\<você>\.ssh\CHAVE.key" /inheritance:r /grant:r "$($env:USERNAME):R"
ssh -i "C:\Users\<você>\.ssh\CHAVE.key" ubuntu@163.176.76.93

# Docker (o cloud-init falhou nessa VM; instalado na mão)
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker && sudo usermod -aG docker ubuntu   # depois: sair e entrar de novo

# Swap de 2 GB (se `free -h` mostrar Swap 0)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Código e .env
git clone https://github.com/Leo-gsilva/Keychain-Project.git && cd Keychain-Project
cp backend/.env.example backend/.env && nano backend/.env
cp deploy/.env.example deploy/.env && nano deploy/.env

# Subir
cd deploy
alias dc='docker compose -f docker-compose.yml -f docker-compose.vm.yml -f docker-compose.https.yml'
dc pull && dc up -d --no-build
dc logs -f caddy     # espere "certificate obtained successfully"; sair do log: Ctrl+C
```

Para o atalho `dc` ficar permanente:
```bash
echo "alias dc='docker compose -f docker-compose.yml -f docker-compose.vm.yml -f docker-compose.https.yml'" >> ~/.bashrc
```

## Dia a dia (dentro de `~/Keychain-Project/deploy`)

| O quê | Comando |
|---|---|
| Atualizar depois de um push (espere o Actions ficar verde) | `git pull && dc pull && dc up -d --no-build` |
| Ver o estado dos contêineres | `dc ps` |
| Ver logs (sair: `Ctrl+C`, o sistema continua rodando) | `dc logs -f backend` / `dc logs -f caddy` / `dc logs -f db` |
| Reiniciar só o backend (ex.: mudou o `backend/.env`) | `dc up -d --no-build backend` |
| Memória da VM | `free -h` |
| Backup do banco | `docker exec keychain-db pg_dump -U keychain keychain > ~/backup-$(date +%F).sql` |
| Restaurar um backup | `cat ~/backup-AAAA-MM-DD.sql \| docker exec -i keychain-db psql -U keychain keychain` |

## Problemas comuns

- **Site não abre:** regra 80/443 na Security List e `iptables` da VM; `dc ps` para ver se tudo está `Up`.
- **"Not secure" / certificado não sai:** o domínio precisa apontar para o IP (`nslookup miguelchaveiro.duckdns.org`)
  e as portas 80 **e** 443 precisam estar abertas; veja `dc logs caddy`.
- **Login falha / erro de CORS:** `CORS_ORIGINS` tem que ser exatamente o endereço do navegador (`https://...`);
  depois de mudar, `dc up -d --no-build backend`.
- **Backend não conecta no banco:** a senha do banco mudou no `.env` depois da primeira subida. O Postgres continua com a antiga.
- **`pull` dá `denied`:** os pacotes no GitHub (Packages) voltaram a ficar privados.
- **Site lento e `free -h` com swap alto o tempo todo:** a VM está pequena demais; considerar a Ampere (6 GB).
- **E-mail de confirmação não sai:** variáveis `MAIL_*` no `backend/.env` e reinício do backend; erro aparece em `dc logs backend`.
