package br.com.senac.backend.repository;

import br.com.senac.backend.models.entities.Account;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface AccountRepository extends JpaRepository<Account, Integer> {
    // E-mail não diferencia maiúsculas: "Miguel@Gmail.com" e "miguel@gmail.com" são a mesma conta
    Optional<Account> findByEmailIgnoreCase(String email);
    Optional<Account> findByCpf(String cpf);
}