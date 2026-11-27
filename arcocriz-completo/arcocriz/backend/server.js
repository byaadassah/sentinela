
const express = require("express");
const fs = require("fs");
const path = require("path");
const net = require("net");
const cors = require("cors");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DB_FILE = path.join(__dirname, "db.json");
const FRONTEND_DIR = path.join(__dirname, "../frontend");

app.use(express.json({ limit: "5mb" }));
app.use(cors());
app.use(express.static(FRONTEND_DIR));

// BANCO DE DADOS
function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    const db = {
      usuarios: [],
      pacientes: [],
      triagens: [],
      consultas: [],
      altas: [],
      estoque: [],
      historico_estoque: [],
      tv_chamada: null,
      tv_historico: []
    };

    writeDB(db);
    return db;
  }

  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));

  if (!Array.isArray(db.usuarios)) db.usuarios = [];
  if (!Array.isArray(db.pacientes)) db.pacientes = [];

  // Registros antigos do banco não tinham id: completa para não ficarem órfãos.
  db.usuarios.forEach((usuario, indice) => {
    if (!usuario.id) usuario.id = 1776857000000 + indice;
  });
  if (!Array.isArray(db.triagens)) db.triagens = [];
  if (!Array.isArray(db.consultas)) db.consultas = [];
  if (!Array.isArray(db.altas)) db.altas = [];
  if (!Array.isArray(db.estoque)) db.estoque = [];
  if (!Array.isArray(db.historico_estoque)) db.historico_estoque = [];
  if (db.tv_chamada === undefined) db.tv_chamada = null;
  if (!Array.isArray(db.tv_historico)) db.tv_historico = [];

  return db;
}

function writeDB(db) {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify(db, null, 2),
    "utf8"
  );
}

function isPortFree(port) {
  // A porta só é considerada livre se NENHUM host retornar "EADDRINUSE".
  // Hosts indisponíveis (ex.: IPv6 desativado) são ignorados.
  const hosts = ["127.0.0.1", "0.0.0.0", "::1", "::"];

  function testHost(host) {
    return new Promise((resolve) => {
      const tester = net.createServer();
      tester.once("error", (erro) => {
        resolve(!(erro.code === "EADDRINUSE" || erro.code === "EACCES"));
      });
      tester.once("listening", () => {
        tester.close(() => resolve(true));
      });
      tester.listen(port, host);
    });
  }

  return hosts.reduce(
    (anterior, host) => anterior.then((livre) => (livre ? testHost(host) : false)),
    Promise.resolve(true)
  );
}

async function resolvePort(startPort = PORT, maxAttempts = 10) {
  startPort = Number(startPort);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidatePort = Number(startPort) + attempt;
    const isFree = await isPortFree(candidatePort);

    if (isFree) {
      return candidatePort;
    }
  }

  throw new Error(`Nenhuma porta disponível entre ${startPort} e ${startPort + maxAttempts - 1}.`);
}

function tratarErro(res, erro, mensagem) {
  console.error(mensagem, erro);

  if (!res.headersSent) {
    res.status(500).json({
      erro: mensagem
    });
  }
}

function usuarioPublico(usuario) {
  return {
    id: usuario.id,
    usuario: usuario.usuario,
    tipo: usuario.tipo
  };
}

// TESTAR API
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    mensagem: "API funcionando"
  });
});

// LOGIN
app.post("/login", (req, res) => {
  try {
    const { usuario, senha } = req.body || {};

    if (
      typeof usuario !== "string" ||
      typeof senha !== "string" ||
      !usuario.trim() ||
      !senha
    ) {
      return res.status(400).json({
        erro: "Informe usuário e senha."
      });
    }

    const db = readDB();

    const nome = usuario.trim().toLowerCase();

    const encontrado = db.usuarios.find(u =>
      typeof u.usuario === "string" &&
      u.usuario.trim().toLowerCase() === nome &&
      u.senha === senha
    );

    if (!encontrado) {
      return res.status(401).json({
        erro: "Usuário ou senha incorretos."
      });
    }

    res.json(usuarioPublico(encontrado));

  } catch (erro) {
    tratarErro(res, erro, "Erro ao realizar login.");
  }
});

// LISTAR USUÁRIOS
app.get("/usuarios", (req, res) => {
  try {
    const db = readDB();

    res.json(
      db.usuarios.map(usuarioPublico)
    );

  } catch (erro) {
    tratarErro(res, erro, "Erro ao listar usuários.");
  }
});

// CADASTRAR USUÁRIO
app.post("/usuarios", (req, res) => {
  try {
    const { usuario, senha, tipo } = req.body || {};

    if (
      typeof usuario !== "string" ||
      typeof senha !== "string" ||
      typeof tipo !== "string" ||
      !usuario.trim() ||
      !senha ||
      !tipo
    ) {
      return res.status(400).json({
        erro: "Preencha todos os campos."
      });
    }

    const tiposPermitidos = [
      "atendimento",
      "triagem",
      "medico",
      "almoxarifado"
    ];

    if (!tiposPermitidos.includes(tipo)) {
      return res.status(400).json({
        erro: "Tipo de usuário inválido."
      });
    }

    const db = readDB();
    const nome = usuario.trim().toLowerCase();

    const existe = db.usuarios.some(u =>
      typeof u.usuario === "string" &&
      u.usuario.trim().toLowerCase() === nome
    );

    if (existe) {
      return res.status(409).json({
        erro: "Este usuário já está cadastrado."
      });
    }

    const novoUsuario = {
      id: Date.now(),
      usuario: usuario.trim(),
      senha,
      tipo
    };

    db.usuarios.push(novoUsuario);
    writeDB(db);

    res.status(201).json({
      mensagem: "Usuário cadastrado com sucesso.",
      usuario: usuarioPublico(novoUsuario)
    });

  } catch (erro) {
    tratarErro(res, erro, "Erro ao cadastrar usuário.");
  }
});

// ESTOQUE DE MEDICAMENTOS
app.get("/estoque", (req, res) => {
  try {
    res.json(readDB().estoque);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao consultar o estoque.");
  }
});

app.post("/estoque", (req, res) => {
  try {
    const { nome, quantidade, unidade, categoria } = req.body || {};
    const nomeTratado = typeof nome === "string" ? nome.trim() : "";
    const qtd = Number(quantidade);

    if (!nomeTratado || !Number.isSafeInteger(qtd) || qtd < 1) {
      return res.status(400).json({ erro: "Informe o medicamento e uma quantidade inteira maior que zero." });
    }

    if (typeof unidade !== "string" || !unidade.trim() ||
        typeof categoria !== "string" || !categoria.trim()) {
      return res.status(400).json({ erro: "Informe a unidade e a categoria do medicamento." });
    }

    const db = readDB();
    const duplicado = db.estoque.some(item =>
      typeof item.nome === "string" &&
      item.nome.trim().toLowerCase() === nomeTratado.toLowerCase()
    );

    if (duplicado) {
      return res.status(409).json({ erro: "Este medicamento já está cadastrado. Use a opção de reposição." });
    }

    const medicamento = {
      id: Date.now().toString(),
      nome: nomeTratado,
      quantidade: qtd,
      unidade: unidade.trim(),
      categoria: categoria.trim(),
      createdAt: new Date().toISOString()
    };

    db.estoque.push(medicamento);
    db.historico_estoque.unshift({
      id: `${medicamento.id}-entrada`,
      medicamentoId: medicamento.id,
      nome: medicamento.nome,
      quantidade: qtd,
      observacao: "Cadastro inicial",
      createdAt: medicamento.createdAt
    });
    writeDB(db);
    res.status(201).json(medicamento);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao cadastrar medicamento no estoque.");
  }
});

app.post("/estoque/:id/ajustes", (req, res) => {
  try {
    const quantidade = Number(req.body?.quantidade);
    const observacao = typeof req.body?.observacao === "string"
      ? req.body.observacao.trim()
      : "";

    if (!Number.isSafeInteger(quantidade) || quantidade === 0) {
      return res.status(400).json({ erro: "Informe uma quantidade inteira diferente de zero." });
    }

    const db = readDB();
    const medicamento = db.estoque.find(item => String(item.id) === req.params.id);
    if (!medicamento) {
      return res.status(404).json({ erro: "Medicamento não encontrado." });
    }

    if (medicamento.quantidade + quantidade < 0) {
      return res.status(400).json({ erro: "A retirada não pode deixar o estoque abaixo de zero." });
    }

    medicamento.quantidade += quantidade;
    db.historico_estoque.unshift({
      id: Date.now().toString(),
      medicamentoId: medicamento.id,
      nome: medicamento.nome,
      quantidade,
      observacao,
      createdAt: new Date().toISOString()
    });
    writeDB(db);
    res.json(medicamento);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao ajustar o estoque.");
  }
});

app.get("/estoque/historico", (req, res) => {
  try {
    res.json(readDB().historico_estoque.slice(0, 30));
  } catch (erro) {
    tratarErro(res, erro, "Erro ao consultar o histórico do estoque.");
  }
});

// CADASTRAR PACIENTE - ATENDIMENTO
app.post("/atendimento", (req, res) => {
  try {
    const { nome, cpf, tipo } = req.body || {};

    if (typeof nome !== "string" || !nome.trim()) {
      return res.status(400).json({
        erro: "Informe o nome do paciente."
      });
    }

    const cpfTratado = typeof cpf === "string" ? cpf.replace(/\D/g, "") : "";

    if (cpfTratado && cpfTratado.length !== 11) {
      return res.status(400).json({
        erro: "O CPF deve ter 11 dígitos."
      });
    }

    const db = readDB();

    const paciente = {
      id: Date.now(),
      nome: nome.trim(),
      cpf: cpfTratado,
      tipo: tipo || "",
      status: "triagem",
      createdAt: new Date().toISOString()
    };

    db.pacientes.push(paciente);
    writeDB(db);

    res.status(201).json(paciente);

  } catch (erro) {
    tratarErro(res, erro, "Erro ao cadastrar paciente.");
  }
});

// LISTAR PACIENTES
app.get("/pacientes", (req, res) => {
  try {
    res.json(readDB().pacientes);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao listar pacientes.");
  }
});

// CADASTRAR TRIAGEM
app.post("/triagem", (req, res) => {
  try {
    const {
      nome,
      sintoma,
      temperatura,
      alergia,
      observacao
    } = req.body || {};

    let risco = req.body?.risco;

    if (typeof nome !== "string" || !nome.trim()) {
      return res.status(400).json({
        erro: "Informe o nome do paciente."
      });
    }

    const temp = temperatura === "" || temperatura == null
      ? null
      : Number(temperatura);

    const temperaturaForaDoIntervalo =
      temp !== null &&
      (!Number.isFinite(temp) || temp <= 25 || temp >= 45);

    if (temperaturaForaDoIntervalo) {
      return res.status(400).json({
        erro: "Temperatura inválida. Informe um valor entre 25 °C e 45 °C."
      });
    }

    if (temp !== null && temp >= 39) {
      risco = "vermelho";
    } else if (temp !== null && temp >= 38) {
      risco = "amarelo";
    } else if (!risco) {
      risco = "verde";
    }

    const db = readDB();

    const triagem = {
      id: Date.now(),
      nome: nome.trim(),
      sintoma: sintoma || "",
      temperatura: temp,
      alergia: alergia || "",
      observacao: observacao || "",
      risco,
      status: "aguardando_medico",
      createdAt: new Date().toISOString()
    };

    db.triagens.push(triagem);
    const chamada = {
      id: triagem.id,
      paciente: triagem.nome,
      localTipo: "Sala",
      localNumero: "02 - Médico",
      risco: triagem.risco,
      createdAt: triagem.createdAt
    };
    db.tv_chamada = chamada;
    db.tv_historico.unshift(chamada);
    db.tv_historico = db.tv_historico.slice(0, 5);
    writeDB(db);

    res.status(201).json(triagem);

  } catch (erro) {
    tratarErro(res, erro, "Erro ao cadastrar triagem.");
  }
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  try {
    res.json(readDB().triagens);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao listar triagens.");
  }
});

// CHAMAR PACIENTE NA TV
app.post("/tv/chamar", (req, res) => {
  try {
    const {
      localTipo,
      localNumero,
      paciente
    } = req.body || {};

    if (typeof paciente !== "string" || !paciente.trim()) {
      return res.status(400).json({
        erro: "Informe o paciente."
      });
    }

    const db = readDB();

    const chamada = {
      id: Date.now().toString(),
      localTipo: localTipo || "",
      localNumero: localNumero || "",
      paciente,
      hora: new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      })
    };

    db.tv_chamada = chamada;
    db.tv_historico.unshift(chamada);
    db.tv_historico = db.tv_historico.slice(0, 5);

    writeDB(db);

    res.status(201).json(chamada);

  } catch (erro) {
    tratarErro(res, erro, "Erro ao chamar paciente.");
  }
});

// CONSULTAR CHAMADA DA TV
app.get("/tv/chamada", (req, res) => {
  try {
    const db = readDB();
    const chamadaSolicitada = req.query.id
      ? db.tv_historico.find(item => String(item.id) === String(req.query.id))
      : null;

    res.json({
      chamada: chamadaSolicitada || db.tv_chamada,
      historico: db.tv_historico
    });

  } catch (erro) {
    tratarErro(res, erro, "Erro ao consultar chamadas.");
  }
});

// LISTA DE MEDICAÇÕES
app.get("/lista-medicacoes", (req, res) => {
  res.json([
    "Dipirona",
    "Paracetamol",
    "Ibuprofeno",
    "Amoxicilina",
    "Azitromicina",
    "Loratadina",
    "Omeprazol",
    "Buscopan",
    "Dramin",
    "Soro fisiológico"
  ]);
});

// REGISTRAR CONSULTA
app.post("/consulta", (req, res) => {
  try {
    const {
      paciente,
      diagnostico,
      medicacao,
      obs
    } = req.body || {};

    if (typeof paciente !== "string" || !paciente.trim()) {
      return res.status(400).json({
        erro: "Informe o paciente."
      });
    }

    const db = readDB();

    const consulta = {
      id: Date.now(),
      paciente: paciente.trim(),
      diagnostico: diagnostico || "",
      medicacao: medicacao || "",
      obs: obs || "",
      createdAt: new Date().toISOString()
    };

    db.consultas.push(consulta);
    writeDB(db);

    res.status(201).json(consulta);

  } catch (erro) {
    tratarErro(res, erro, "Erro ao registrar consulta.");
  }
});

// LISTAR CONSULTAS
app.get("/medicacoes", (req, res) => {
  try {
    res.json(readDB().consultas);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao listar consultas.");
  }
});

// ALTAS E PRESCRIÇÕES PARA CASA
app.get("/altas", (req, res) => {
  try {
    res.json(readDB().altas);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao consultar as altas.");
  }
});

app.post("/alta", (req, res) => {
  try {
    const { consultaId, medicacoesCasa, orientacoes } = req.body || {};

    if (consultaId === undefined || consultaId === null || String(consultaId).trim() === "") {
      return res.status(400).json({ erro: "Selecione a consulta do paciente." });
    }

    if (typeof medicacoesCasa !== "string" || !medicacoesCasa.trim()) {
      return res.status(400).json({ erro: "Informe as medicações para casa prescritas pelo médico." });
    }

    if (orientacoes !== undefined && typeof orientacoes !== "string") {
      return res.status(400).json({ erro: "As orientações devem ser um texto válido." });
    }

    if (medicacoesCasa.length > 5000 || (orientacoes && orientacoes.length > 5000)) {
      return res.status(400).json({ erro: "O texto das prescrições e orientações deve ter até 5.000 caracteres." });
    }

    const db = readDB();
    const consulta = db.consultas.find(item => String(item.id) === String(consultaId));

    if (!consulta) {
      return res.status(404).json({ erro: "A consulta selecionada não foi encontrada." });
    }

    if (db.altas.some(item => String(item.consultaId) === String(consulta.id))) {
      return res.status(409).json({ erro: "A alta desta consulta já foi registrada." });
    }

    const alta = {
      id: Date.now(),
      consultaId: consulta.id,
      paciente: consulta.paciente,
      diagnostico: consulta.diagnostico || "",
      medicacaoConsultorio: consulta.medicacao,
      medicacoesCasa: medicacoesCasa.trim(),
      orientacoes: (orientacoes || "").trim(),
      createdAt: new Date().toISOString()
    };

    db.altas.push(alta);
    const chamada = {
      id: alta.id,
      paciente: alta.paciente,
      localTipo: "Recepção",
      localNumero: "",
      createdAt: alta.createdAt
    };
    db.tv_chamada = chamada;
    db.tv_historico.unshift(chamada);
    db.tv_historico = db.tv_historico.slice(0, 5);
    writeDB(db);
    res.status(201).json(alta);
  } catch (erro) {
    tratarErro(res, erro, "Erro ao registrar a alta.");
  }
});

// TRATAR JSON INVÁLIDO
app.use((erro, req, res, next) => {
  if (erro instanceof SyntaxError && "body" in erro) {
    return res.status(400).json({
      erro: "O JSON enviado é inválido."
    });
  }

  console.error("Erro não tratado:", erro);

  res.status(500).json({
    erro: "Erro interno do servidor."
  });
});

// ROTA NÃO ENCONTRADA
app.use((req, res) => {
  res.status(404).json({
    erro: "Rota não encontrada.",
    metodo: req.method,
    caminho: req.path
  });
});

async function startServer(port = PORT) {
  let selectedPort = Number(port) || PORT;

  try {
    selectedPort = await resolvePort(selectedPort);
  } catch (erro) {
    console.error("Erro ao encontrar porta livre:", erro.message);
    process.exit(1);
  }

  const server = app.listen(selectedPort, () => {
    console.log(`ArcoCriz — Hospital da Criança rodando em http://localhost:${selectedPort}`);
    console.log(`Frontend: ${FRONTEND_DIR}`);
    console.log(`Banco: ${DB_FILE}`);
  });

  server.on("error", async (erro) => {
    if (erro.code === "EADDRINUSE") {
      console.warn(`Porta ${selectedPort} ocupada. Tentando próxima porta livre...`);
      try {
        const proximaPorta = await resolvePort(selectedPort + 1);
        startServer(proximaPorta);
      } catch (erroPorta) {
        console.error("Erro ao encontrar porta livre:", erroPorta.message);
        process.exit(1);
      }
      return;
    }

    console.error("Erro ao iniciar servidor:", erro);
    process.exit(1);
  });

  return server;
}

if (require.main === module) {
  startServer().catch((erro) => {
    console.error("Falha ao iniciar o servidor:", erro);
    process.exit(1);
  });
}

module.exports = {
  app,
  readDB,
  writeDB,
  resolvePort,
  startServer,
  usuarioPublico,
  tratarErro
};
