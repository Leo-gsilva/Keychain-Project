package br.com.senac.backend.models;

public enum AppointmentStatus {
    // Pedido feito pelo cliente no site, esperando a oficina confirmar (já segura o horário)
    REQUESTED,
    // Confirmado pela oficina (ou criado direto pela equipe)
    CONFIRMED
}
